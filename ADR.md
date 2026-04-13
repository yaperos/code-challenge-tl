# Architecture Decision Record — Wallet Transfer Distributed Saga

**Challenge:** Challenge 2 — Yape Code Challenge (Tech Lead / Staff Level)  
**Date:** 2026-04-12  
**Status:** Accepted

---

## ADR-001: Orquestación sobre Coreografía

### Decisión
La saga se implementa como un **orquestador centralizado** (`TransferSagaOrchestrator`) que dirige el flujo completo emitiendo comandos y reaccionando a eventos de dominio.

### Alternativas consideradas

| Enfoque | Trade-offs |
|---------|-----------|
| **Coreografía** | Cada servicio reacciona a eventos y emite el siguiente. Sin coordinador central. El estado total de la saga es implícito — para saber si una transferencia está en curso hay que correlacionar logs de 5 servicios. La compensación se vuelve un concern distribuido: ¿quién decide cuándo hacer reverse-debit? |
| **Orquestación (elegida)** | Estado de saga explícito y persistido. Compensación centralizada. Trade-off: el orquestador es un SPOF — mitigado con estado en PostgreSQL, por lo que puede recuperarse de cualquier crash. |

### Razonamiento
El reto pide explícitamente "compensation logic for failures." Con orquestación, el lugar donde vive esa lógica es inequívoco:

```typescript
// apps/orchestrator/src/saga/transfer-saga.orchestrator.ts
async onCreditFailed(event: CreditFailedEvent): Promise<void> {
  const saga = await this.loadSaga(event.sagaId);
  if (!saga) return;

  const transitioned = await this.sagaRepo.transitionState(
    saga.id, SagaState.DEBITED, SagaState.COMPENSATING, saga.version,
    { failureReason: event.reason },
  );
  if (!transitioned) return;

  await this.publishUpdate({ ...saga, state: SagaState.COMPENSATING, failureReason: event.reason });
  await this.emitReverseDebit(saga, event.reason);
}
```

Con coreografía, un evento `credit.failed` tendría que llegar al `wallet-service` con suficiente contexto para revertir el débito — creando acoplamiento implícito entre servicios que no deberían conocerse entre sí.

---

## ADR-002: State Machine hand-rolled sobre Temporal

### Decisión
La máquina de estados está implementada directamente en `TransferSagaOrchestrator` con un enum `SagaState` y transiciones atómicas mediante optimistic locking en PostgreSQL. No se usa ningún workflow engine.

### Alternativas consideradas

| Enfoque | Trade-offs |
|---------|-----------|
| **Temporal** | Ejecución durable de workflows out of the box. Maneja retries, timeouts e historial. Requiere servidor Temporal — dependencia operacional adicional no en el stack del challenge. |
| **Conductor / Camunda** | Plataformas maduras con UI. Pesadas para un challenge enfocado. |
| **State machine hand-rolled (elegida)** | Control total. Cero infraestructura extra. Las transiciones son código testeable en aislamiento. |

### Razonamiento
El reto evalúa "distributed systems reasoning", no "usar el tool correcto". Una state machine hand-rolled demuestra entendimiento de los fundamentos del saga pattern — transiciones idempotentes, prevención de double-processing, compensación explícita — de forma que un workflow de Temporal abstraería.

La clave está en `transitionState()`:

```typescript
// apps/orchestrator/src/saga/transfer-saga.repository.ts
async transitionState(
  id: string,
  expectedState: SagaState,
  nextState: SagaState,
  version: number,
  extra: Partial<TransferSagaEntity> = {},
): Promise<boolean> {
  const result = await this.repo
    .createQueryBuilder()
    .update(TransferSagaEntity)
    .set({ state: nextState, ...extra })
    .where('id = :id AND state = :expectedState AND version = :version', {
      id,
      expectedState,
      version,
    })
    .execute();

  return (result.affected ?? 0) > 0;
}
```

El `WHERE state = :expectedState AND version = :version` convierte cada transición en una operación CAS (compare-and-swap). Si dos eventos del mismo saga llegan simultáneamente al orquestador, solo uno ejecutará el `UPDATE` con `affected = 1`. El segundo encontrará `affected = 0` y abortará sin emitir el siguiente comando. Esto previene que una saga se ejecute dos veces en paralelo sin requerir locks distribuidos.

---

## ADR-003: PostgreSQL como base de datos

### Decisión
PostgreSQL 17 para toda la persistencia: estado de saga, balances de wallets, audit log de operaciones, recibos, y el read model CQRS.

### Alternativas consideradas

| Enfoque | Trade-offs |
|---------|-----------|
| **MongoDB** | Document model encaja bien con payloads de saga. Sin `SELECT FOR UPDATE` nativo. Balance negativo requiere locking a nivel de aplicación. |
| **Redis** | Rápido, natural para saga state. No suficientemente durable para operaciones financieras sin AOF persistence + fsync. Sin `SELECT FOR UPDATE`. |
| **PostgreSQL (elegida)** | ACID por servicio. `SELECT FOR UPDATE` nativo para concurrencia de wallets. Única instancia para el challenge — en producción cada servicio tendría su propia DB. |

### Razonamiento
El reto exige "concurrent safety (prevent negative balances)." `SELECT FOR UPDATE` es la solución canónica: el wallet-service adquiere un row-level lock, verifica el balance, aplica la operación, y libera — todo en una sola transacción.

```typescript
// apps/wallet-service/src/wallet/wallet.repository.ts
async findByIdForUpdate(
  walletId: string,
  manager: EntityManager,
): Promise<WalletEntity | null> {
  return manager
    .getRepository(WalletEntity)
    .createQueryBuilder('wallet')
    .setLock('pessimistic_write')        // → SELECT ... FOR UPDATE
    .where('wallet.id = :walletId', { walletId })
    .getOne();
}
```

Toda la operación ocurre dentro de una transacción local. La idempotencia se verifica antes del lock: si la `idempotency_key` ya existe en `wallet_operations`, la operación se descarta sin tocar el balance. Solo si es nueva se adquiere el lock y se muta el estado.

```typescript
// apps/wallet-service/src/wallet/wallet.service.ts
private async executeOperation(
  idempotencyKey: string,
  params: WalletOperationParams,
  type: OperationType,
): Promise<void> {
  await this.dataSource.transaction(async (manager) => {
    // 1. Idempotency check — si ya procesamos, salir sin tocar balance
    const alreadyProcessed = await manager.findOneBy(WalletOperationEntity, { idempotencyKey });
    if (alreadyProcessed) return;

    // 2. Lock pesimista — bloquea la fila hasta el commit
    const wallet = await this.walletRepo.findByIdForUpdate(params.walletId, manager);
    if (!wallet) throw new Error(`Wallet ${params.walletId} not found`);

    const currentBalance = BigInt(wallet.balance);

    // 3. subtractMoney lanza INSUFFICIENT_FUNDS si b > a — nunca balance negativo
    if (type === OperationType.DEBIT) {
      wallet.balance = subtractMoney(currentBalance, params.amount).toString();
    } else {
      wallet.balance = addMoney(currentBalance, params.amount).toString();
    }

    await this.walletRepo.saveWithManager(wallet, manager);
    await manager.save(WalletOperationEntity, operation);
  });
}
```

---

## ADR-004: CQRS Read Model vía evento `transfer.updated`

### Decisión
El orquestador emite un evento `transfer.updated` en **cada transición de estado**, con el contexto completo del saga. El query-service se suscribe exclusivamente a este tópico y hace upsert del read model en cada evento.

### Alternativas consideradas

| Enfoque | Trade-offs |
|---------|-----------|
| **Query-service suscrito a todos los eventos de dominio** | Necesita reconstruir el estado a partir de `debit.succeeded`, `fx.settled`, etc. El query-service debe conocer lógica de negocio. Cualquier nuevo evento de dominio requiere actualizar el query-service. |
| **Lectura directa a la DB del orquestador** | Rompe CQRS. Acoplamiento fuerte entre read y write sides. |
| **`transfer.updated` como evento de proyección (elegida)** | El orquestador es la autoridad del estado. Emite un evento auto-contenido tras cada transición. El query-service es un projector tonto — sin lógica de negocio, solo persistencia. |

### Razonamiento
El orquestador ya conoce el estado completo del saga en cada transición. Emitir ese estado como evento de proyección es cero costo adicional:

```typescript
// apps/orchestrator/src/saga/transfer-saga.orchestrator.ts
private async publishUpdate(
  saga: Pick<TransferSagaEntity, 'id' | 'state' | 'debitWalletId' | 'creditWalletId' | 'amount' | 'currency' | 'fxRate' | 'failureReason'>,
  receiptId: string | null = null,
): Promise<void> {
  const event: TransferUpdatedEvent = {
    sagaId: saga.id,
    state: saga.state,
    debitWalletId: saga.debitWalletId,
    creditWalletId: saga.creditWalletId,
    amount: saga.amount,
    currency: saga.currency,
    fxRate: saga.fxRate,
    receiptId,
    failureReason: saga.failureReason,
  };
  await firstValueFrom(this.kafka.emit(KafkaTopic.TRANSFER_UPDATED, event));
}
```

### Garantía de consistencia
El read model es **eventually consistent**. La ventana de inconsistencia es el lag del consumer group del query-service. En condiciones normales < 500ms. El response incluye metadata que documenta esto explícitamente:

```typescript
// apps/query-service/src/query/transfer-query.service.ts
_consistency: {
  // El read model se actualiza vía proyección de eventos Kafka.
  // La ventana de inconsistencia es el lag del consumer group query-service-group.
  // En condiciones normales < 500ms. Monitorear con kafka.consumer.lag en métricas.
  model: 'eventual',
  eventVersion: model.eventVersion,  // incrementa con cada evento proyectado
},
```

`eventVersion` permite a los clientes detectar si están leyendo un snapshot desactualizado comparando contra el valor esperado.

---

## ADR-005: Tipos wire — `string` para cantidades monetarias

### Decisión
Todas las cantidades monetarias en mensajes Kafka usan `amount: string` (enteros en centavos), no `number` ni `bigint`.

### Alternativas consideradas

| Tipo | Trade-offs |
|------|-----------|
| **`number`** | IEEE 754. `0.1 + 0.2 !== 0.3`. Inaceptable para finanzas. |
| **`bigint`** | Aritmética entera precisa. No JSON-serializable — `JSON.stringify` lanza `TypeError: Do not know how to serialize a BigInt`. Los mensajes Kafka son JSON. |
| **`string` (elegida)** | JSON-safe. Sin pérdida de precisión. `"10000"` representa 100.00 PEN en centavos. |

### Razonamiento
La aritmética financiera ocurre **dentro de los servicios** con `BigInt`, usando `money.helper.ts`. El wire format es `string` exclusivamente por compatibilidad de serialización:

```typescript
// libs/helpers/money.helper.ts
export function subtractMoney(a: bigint, b: bigint): bigint {
  if (b > a) throw new Error('INSUFFICIENT_FUNDS');
  return a - b;
}

export function addMoney(a: bigint, b: bigint): bigint {
  return a + b;
}
```

En el wallet-service, la conversión es explícita en ambas direcciones:

```typescript
// Deserialización: string → bigint para aritmética
const currentBalance = BigInt(wallet.balance);
wallet.balance = subtractMoney(currentBalance, params.amount).toString();

// Serialización: bigint → string para persistencia y wire
operation.amount = params.amount.toString();
```

Este patrón sigue el approach de Stripe y otros sistemas financieros de referencia.

---

## ADR-006: Estado `AMBIGUOUS` para FX timeout (Escalation Pattern)

### Decisión
Cuando la API de FX no responde dentro del timeout configurado, la saga transiciona a `AMBIGUOUS`. No se dispara compensación automática.

### Alternativas consideradas

| Enfoque | Trade-offs |
|---------|-----------|
| **Marcar como `FAILED` + compensar** | Sencillo. Peligroso: si el FX sí procesó el settlement y revertimos el débito, creamos una inconsistencia financiera real — el dinero existe en FX pero el wallet-service lo devolvió. |
| **Reintentar indefinidamente** | Evita tomar una decisión sin información. Bloquea el saga en un loop; un proveedor FX caído puede dejar miles de sagas bloqueados consumiendo recursos. |
| **Timeout corto + `FAILED` automático** | Elimina la ambigüedad con una decisión arbitraria. El riesgo financiero sigue siendo el mismo que la primera alternativa. |
| **Estado `AMBIGUOUS` + reconciliación manual (elegida)** | Honesto sobre la incertidumbre. No crea inconsistencias financieras. Requiere un proceso externo para resolución, pero ese proceso puede actuar con información completa del proveedor FX. |

### Razonamiento
Si el llamado FX hace timeout, no sabemos si el proveedor procesó el settlement o no:
- Si revertimos el débito y el FX sí se procesó → inconsistencia financiera
- Si marcamos como `FAILED` y el FX sí se procesó → el dinero está en el limbo

`AMBIGUOUS` es el único estado sin ruta de compensación automática:

```typescript
// apps/orchestrator/src/saga/transfer-saga.orchestrator.ts
async onFxAmbiguous(event: FxAmbiguousEvent): Promise<void> {
  const saga = await this.loadSaga(event.sagaId);
  if (!saga) return;

  // No se compensa — el estado real del FX es desconocido.
  // Un job de reconciliación externo debe resolverlo antes de reintentar o revertir.
  const failureReason = `FX timeout after ${event.timeoutMs}ms`;
  await this.sagaRepo.transitionState(
    saga.id, SagaState.CREDITED, SagaState.AMBIGUOUS, saga.version,
    { failureReason },
  );
  await this.publishUpdate({ ...saga, state: SagaState.AMBIGUOUS, failureReason });
  this.logger.error(`Saga ${saga.id} AMBIGUOUS — manual reconciliation required`);
}
```

Un proceso de reconciliación externo (fuera del scope del challenge) re-consultaría al proveedor FX y resolvería el saga completándolo o compensándolo.

---

## ADR-007: Setup del Kafka producer — `producerOnlyMode` + conexión eager

### Decisión
Todos los servicios que solo producen mensajes Kafka usan:
1. `producerOnlyMode: true` en `ClientsModule.register()`
2. `kafka.connect()` llamado eagerly en `onModuleInit()`
3. `await firstValueFrom(this.kafka.emit(...))` en cada publicación

### Alternativas consideradas

| Enfoque | Trade-offs |
|---------|-----------|
| **`emit()` sin `firstValueFrom()`** | Más simple visualmente. El Observable es lazy — sin suscriptor el mensaje se descarta silenciosamente. No hay error, no hay log, el saga avanza creyendo que emitió cuando no lo hizo. Fallo silencioso. |
| **`connect()` lazy (default de NestJS)** | El primer `emit()` dispara `connect()` que inicia producer + consumer group. El consumer join tarda 3+ segundos. El primer mensaje se envía con alta latencia y puede perderse si el timeout de la transacción HTTP es corto. |
| **Sin `producerOnlyMode`** | `connect()` crea un consumer group para reply topics aunque el servicio nunca los use. Dos consumer groups en Kafka por cada servicio que solo necesita producir, más latencia de startup. |
| **`producerOnlyMode: true` + eager connect + `firstValueFrom` (elegida)** | Conexión al broker en startup — sin latencia en el critical path. Solo producer, sin consumer groups innecesarios. `firstValueFrom()` garantiza entrega confirmada por el broker antes de continuar. |

### Razonamiento
`ClientKafka.emit()` de NestJS retorna un `Observable` lazy — sin suscriptor, el mensaje nunca se envía. `firstValueFrom()` suscribe y resuelve cuando el broker confirma la recepción.

Sin `producerOnlyMode: true`, `connect()` también arranca un consumer group para reply topics — innecesario para emitters fire-and-forget y añade 3+ segundos de latencia al primer emit mientras el consumer se une al grupo.

```typescript
// apps/orchestrator/src/saga/transfer-saga.orchestrator.ts
async onModuleInit(): Promise<void> {
  // Conectar el producer antes de que llegue el primer request HTTP o mensaje Kafka.
  // Con producerOnlyMode: true, connect() solo inicializa el producer — sin consumer group.
  await this.kafka.connect();
}

private async emitDebit(saga: TransferSagaEntity): Promise<void> {
  const cmd: DebitWalletCommand = {
    sagaId: saga.id,
    walletId: saga.debitWalletId,
    amount: saga.amount,
    currency: saga.currency,
  };
  // firstValueFrom() es necesario: emit() retorna un Observable lazy.
  // Sin suscripción, el mensaje se descarta silenciosamente.
  await firstValueFrom(this.kafka.emit(KafkaTopic.DEBIT_WALLET, cmd));
}
```

---

## ADR-008: Webpack bundling para resolución de path aliases

### Decisión
Cada servicio compila con webpack (`nest build --webpack`) en lugar de la transpilación estándar de tsc.

### Problema
Los path aliases de TypeScript (`@contracts/`, `@common/`, `@helpers/`) son resueltos por el compilador durante el type checking pero **no son reescritos** en el JavaScript de salida. Node.js no puede resolver `@contracts/topics` en runtime.

### Alternativas consideradas

| Enfoque | Trade-offs |
|---------|-----------|
| **`tsconfig-paths/register`** | Resolución de paths en runtime. Añade overhead. Puede generar conflictos con distintos modos de resolución de módulos. |
| **`module-alias`** | Similar al anterior. Requiere mantener un segundo mapa de aliases fuera de `tsconfig.json`. |
| **Imports relativos en todo el código** | Elimina el problema. `../../libs/contracts/topics` es ilegible y frágil en un monorepo. |
| **Webpack + TsconfigPathsPlugin (elegida)** | Los aliases se reescriben en compile time. Cero overhead en runtime. El `dist/main.js` resultante no contiene ninguna referencia a `@contracts/` — están reemplazadas por el código real de los módulos. |

### Configuración
Cada servicio tiene un `webpack.config.js` idéntico:

```javascript
// apps/orchestrator/webpack.config.js
const nodeExternals = require('webpack-node-externals');
const { TsconfigPathsPlugin } = require('tsconfig-paths-webpack-plugin');
const path = require('path');

module.exports = {
  entry: './src/main.ts',
  target: 'node',
  // nodeExternals mantiene node_modules externos (no bundleados) —
  // evita el bundle de 200MB mientras sigue resolviendo los aliases de libs/
  externals: [nodeExternals({ modulesDir: path.resolve(__dirname, '../../node_modules') })],
  resolve: {
    extensions: ['.ts', '.js'],
    // TsconfigPathsPlugin reescribe @contracts/ → ruta relativa real en compile time
    plugins: [new TsconfigPathsPlugin({ configFile: './tsconfig.json' })],
  },
  module: {
    rules: [{ test: /\.ts$/, use: 'ts-loader', exclude: /node_modules/ }],
  },
  output: { filename: 'main.js', path: path.resolve(__dirname, 'dist') },
};
```

---

## ADR-009: Graceful Shutdown en consumers Kafka

### Decisión
Todos los servicios llaman `app.enableShutdownHooks()` en el bootstrap, antes de conectarse a Kafka.

### Problema
Sin shutdown hooks, cuando Docker envía `SIGTERM` (deploy, restart, scale-down), el proceso termina inmediatamente con mensajes Kafka en vuelo. El consumer no hace commit del offset — Kafka reentrega esos mensajes al próximo consumer tras el rebalanceo. Si la transacción de DB ya hizo commit parcialmente en ese momento, hay inconsistencia entre el estado persistido y el offset de Kafka.

### Lo que `enableShutdownHooks()` hace
NestJS intercepta `SIGTERM` y llama `app.close()`, que a su vez llama `onApplicationShutdown()` en todos los providers registrados. El `ServerKafka` de NestJS implementa este lifecycle hook para desconectar el consumer de forma limpia (commit de offsets pendientes, pausa de consumo de nuevas particiones).

### Limitación conocida
`enableShutdownHooks()` da una ventana de shutdown ordenado pero no garantiza exactly-once processing. Si la transacción tarda más que el `terminationGracePeriodSeconds` de Kubernetes (default: 30s), el proceso igualmente se mata con `SIGKILL`. La solución completa requiere idempotencia en el consumer (que sí existe vía `idempotencyKey`) para que la reentrega sea inocua.

---

## Qué cambiaría con más tiempo

1. **Outbox pattern para produces Kafka** — Actualmente guardar el estado en DB y emitir a Kafka son dos operaciones separadas. Si el proceso crashea entre ellas, el estado de la saga se guarda pero el mensaje Kafka se pierde. Un outbox transaccional (escribir en DB + tabla outbox en una sola transacción, relay process lee el outbox) eliminaría este gap completamente.

2. **Dead Letter Topic (DLT) por cada comando Kafka** — Cuando `KafkaExceptionFilter` relanza el error, KafkaJS reinicia el consumer y reintenta el mismo mensaje. Tras N reintentos, el consumer crashea indefinidamente. Un DLT capturaría esos mensajes envenenados, los sacaría del flujo principal, y los haría visibles para operaciones sin bloquear el resto del pipeline.

3. **Correlation ID estructurado en logs** — El `sagaId` aparece en los logs del orchestrator pero no fluye como campo JSON estructurado a través de todos los servicios. En producción se implementaría con `AsyncLocalStorage` propagando el `sagaId` desde el mensaje Kafka al contexto de ejecución, y el `LoggingInterceptor` lo emitería en cada línea de log.

4. **DB por servicio** — Todos los servicios comparten una instancia PostgreSQL por simplicidad. En producción, cada servicio debe poseer sus datos sin schema compartido.

5. **Job de reconciliación para AMBIGUOUS** — Un proceso programado que re-consulta al proveedor FX y resuelve los sagas en estado `AMBIGUOUS` automáticamente.

6. **Integration tests con testcontainers** — Los tests actuales son unitarios. Tests de integración con Postgres + Kafka reales en Docker darían garantías mucho más fuertes para el flujo multi-paso del saga.

7. **Estrategia explícita de rebuild del read model** — Si el read model se corrompe o se agrega un campo nuevo, la solución con este diseño es truncar `transfer_read_models` y reprocesar `transfer.updated` desde offset 0. Esto funciona porque `transfer.updated` contiene el estado completo del saga en cada evento — no hay que reconstruir desde múltiples streams. Vale la pena documentarlo formalmente y exponer un endpoint de admin (`POST /admin/rebuild-projection`) para ejecutarlo de forma controlada.

---

## Limitaciones conocidas

| Limitación | Impacto | Mitigación |
|-----------|---------|-----------|
| Sin outbox transaccional | Estado puede guardarse sin que el mensaje Kafka correspondiente se envíe | Probabilidad baja; la idempotencia en consumers hace la reentrega inocua; el saga puede re-conducirse desde su estado persistido |
| Sin Dead Letter Topic | Mensajes envenenados reinician el consumer indefinidamente | `KafkaExceptionFilter` loguea el error — visible para operaciones, pero bloquea la partición hasta resolución manual |
| Correlation ID no fluye como campo estructurado | El `sagaId` aparece en logs del orchestrator pero no en los demás servicios | Todos los logs incluyen el nombre del servicio; el `sagaId` está en el payload del mensaje Kafka para correlación manual |
| Una partición Kafka por tópico | Sin escalado horizontal de consumers. Con múltiples instancias, los rebalanceos de particiones causarían reentrega masiva de mensajes en vuelo | Aceptable para una instancia por servicio; en producción: múltiples particiones + `group.instance.id` (static membership) para minimizar rebalanceos |
| Instancia PostgreSQL compartida | Servicios no totalmente aislados a nivel de datos | Cada servicio usa conexiones TypeORM separadas y conjuntos de entidades distintos |
| `AMBIGUOUS` requiere resolución manual | FX timeouts dejan la saga en limbo | Job de reconciliación documentado como próximo paso |
| Race condition en creación de saga | Dos POSTs simultáneos idénticos pueden crear dos sagas | El índice único en `idempotencyKey` atrapa el segundo con error de constraint; en producción: `INSERT ... ON CONFLICT DO NOTHING` |
| Sin autenticación en endpoints HTTP | `POST /transfers` y `GET /transfers/:id` son abiertos | Fuera del scope de un challenge de infraestructura distribuida |
