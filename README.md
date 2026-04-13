# Yape Transfer Service

Solución al **Challenge 2 — Transferencia de wallets con saga distribuida**.

Sistema de transferencias entre wallets en distintos países implementado con **Saga Orchestration**, **Transactional Outbox**, **CQRS** y **Optimistic Locking**, sobre NestJS + Kafka (Redpanda) + PostgreSQL + Redis.

---

## Índice

- [Arquitectura](#arquitectura)
- [Decisiones de diseño](#decisiones-de-diseño)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Requisitos](#requisitos)
- [Levantar la aplicación](#levantar-la-aplicación)
- [API](#api)
- [Escenarios de prueba](#escenarios-de-prueba)
- [Variables de entorno](#variables-de-entorno)
- [Observabilidad](#observabilidad)

---

## Arquitectura

```
POST /transfers
     │
     ▼ 202 Accepted (inmediato)
┌─────────────────────────────┐
│   TransferOrchestrator      │  ← NestJS service
│   (Saga State Machine)      │
└────────────┬────────────────┘
             │ outbox → Kafka
             ▼
    ┌─────────────────┐
    │   WalletService │ → Debit wallet origen
    └────────┬────────┘
             │ evt.WalletDebited
             ▼
    ┌─────────────────┐
    │   WalletService │ → Credit wallet destino
    └────────┬────────┘
             │ evt.WalletCredited
             ▼
    ┌─────────────────┐
    │    FX Service   │ → Liquidar tipo de cambio (API externa mock)
    └────────┬────────┘
             │ evt.FXSettled
             ▼
    ┌─────────────────┐
    │ Receipt Service │ → Emitir comprobante
    └────────┬────────┘
             │ evt.ReceiptEmitted → evt.TransferCompleted
             ▼
    ┌─────────────────────────────┐
    │  ReadModelProjector         │ → Redis + PostgreSQL (CQRS read side)
    └─────────────────────────────┘
             │
             ▼
GET /transfers/:id ← Redis (< 5ms)
```

### Compensación automática (cuando CreditWallet falla)

```
WalletCreditFailed
     │
     ▼
Orchestrator emite ReverseDebit
     │
     ▼
WalletService revierte el débito
     │
     ▼
Transfer: status=FAILED, compensated=true, balance origen restaurado
```

---

## Decisiones de diseño

### Por qué Saga Orchestration (no coreografía)

| | Orquestación | Coreografía |
|---|---|---|
| Estado de la saga | Centralizado, auditable | Distribuido entre servicios |
| Compensación | El orquestador sabe exactamente qué revertir | Cada servicio debe inferirlo |
| Debug | Un solo lugar donde ver qué pasó | Requiere correlacionar eventos de N servicios |
| Antipatrón evitado | ✅ Sin transacciones distribuidas | ⚠️ Riesgo de estados inconsistentes implícitos |

### Por qué Transactional Outbox

El problema: si cambiamos estado en DB y publicamos a Kafka en operaciones separadas, un crash entre ambas deja la saga en estado inconsistente.

La solución: escribir el evento en la **misma transacción** que el cambio de estado, en la tabla `outbox_events`. El `OutboxRelay` publica desde outbox a Kafka con `FOR UPDATE SKIP LOCKED`.

Garantía: **at-least-once delivery**. Los consumidores son idempotentes por diseño.

### Por qué FX_AMBIGUOUS como estado explícito

Un timeout del proveedor FX no es lo mismo que un rechazo:
- **Rechazo** → sabemos que no ejecutó → compensamos de inmediato
- **Timeout** → no sabemos si ejecutó → compensar podría revertir un FX ya procesado

`FX_AMBIGUOUS` suspende la saga sin compensar, reintenta automáticamente hasta N veces, y escala a `MANUAL_REVIEW` si no se resuelve. Un humano investiga y decide si completar o revertir.

### Por qué Optimistic Locking con RETURNING id

```sql
UPDATE wallets
SET balance_cents = balance_cents - $1, version = version + 1
WHERE id = $2 AND version = $3 AND balance_cents >= $1 AND status = 'ACTIVE'
RETURNING id
-- array vacío → conflicto de versión → retry
```

`FOR UPDATE` bloquearía la fila durante toda la transacción. Optimistic locking permite concurrencia real: solo hay conflicto si dos transacciones tocan la misma wallet simultáneamente.

### Por qué CQRS con Redis

`GET /transfers/:id` puede llamarse frecuentemente (polling). Leer de `saga_instances` con JOINs bajo carga es costoso. El read model proyecta todos los eventos en una vista desnormalizada en Redis (< 5ms) con PostgreSQL como respaldo durable.

> Para la documentación completa de decisiones de arquitectura ver [ARCHITECTURE.md](./ARCHITECTURE.md).

---

## Estructura del proyecto

```
src/
├── transfer-orchestrator/       # Saga central + HTTP API
│   ├── api/                     # Controller, DTOs
│   ├── application/services/    # TransferOrchestratorService (state machine)
│   └── domain/
│       ├── entities/            # SagaInstanceEntity, TransferEntity
│       ├── enums/               # TransferStatus, SagaStep
│       └── state-machine/       # SagaStateMachine (transiciones explícitas)
│
├── wallet/                      # Débito, crédito y reverso de wallets
│   ├── application/handlers/    # DebitWalletHandler, CreditWalletHandler, ReverseDebitHandler
│   ├── domain/entities/         # WalletEntity (optimistic locking)
│   └── infrastructure/          # Kafka consumer de comandos
│
├── fx/                          # Liquidación de tipo de cambio
│   ├── application/handlers/    # SettleFXHandler (timeout ambiguo)
│   └── infrastructure/          # Kafka consumer
│
├── receipt/                     # Emisión de comprobantes
│   ├── application/handlers/    # EmitReceiptHandler
│   └── infrastructure/          # Kafka consumer
│
├── read-model/                  # CQRS read side
│   ├── application/             # TransferStateProjector, ReadModelQueryService
│   └── infrastructure/
│       ├── cache/               # RedisReadModelCache
│       ├── kafka/               # ProjectionEventsConsumer
│       └── persistence/         # TransferReadModelRepository
│
├── common/
│   ├── outbox/                  # OutboxRepository, OutboxRelayService
│   ├── idempotency/             # ProcessedEventsRepository
│   └── events/                  # buildEventMetadata
│
└── kafka/                       # KafkaProducer, KafkaConsumerFactory, topics
```

---

## Requisitos

| Herramienta | Versión mínima |
|---|---|
| Node.js | 20+ |
| Docker | 24+ |
| Docker Compose | v2+ |
| npm | 9+ |

---

## Levantar la aplicación

### Opción A — Desarrollo local (recomendada para explorar el código)

**1. Instalar dependencias**

```bash
npm install
```

**2. Levantar infraestructura**

```bash
docker compose up -d postgres redis redpanda
```

Verificar que los 3 servicios estén `healthy`:

```bash
docker compose ps
```

> Esperar 20-30 segundos hasta que Redpanda inicialice completamente su group coordinator.

**3. Configurar variables de entorno**

El archivo `.env` ya viene con los valores por defecto para desarrollo local:

```env
DATABASE_URL=postgresql://yape:yape_secret@localhost:5432/yape_transfers
REDIS_URL=redis://localhost:6379
KAFKA_BROKERS=localhost:19092
```

**4. Compilar y levantar**

```bash
npm run build
node dist/main
```

O en modo watch:

```bash
npm run start:dev
```

Salida esperada:

```
🚀 Yape Transfer Service running on port 3000
📖 API prefix: /api/v1
[ConsumerGroup] Consumer has joined the group  ← aparece 5 veces (uno por servicio)
```

---

### Opción B — Docker Compose completo (app incluida)

```bash
docker compose up --build
```

> Usa `.env.docker` con las URLs internas de los contenedores (`postgres`, `redis`, `redpanda`).

---

### Detener

```bash
# Solo infraestructura
docker compose down

# Infraestructura + borrar volúmenes (datos perdidos)
docker compose down -v
```

---

## API

### Base URL

```
http://localhost:3000/api/v1
```

---

### POST /transfers — Crear transferencia

**Headers:**

| Header | Requerido | Descripción |
|---|---|---|
| `x-idempotency-key` | ✅ | Clave única del cliente. Misma clave = mismo resultado. |
| `Content-Type` | ✅ | `application/json` |
| `x-correlation-id` | Opcional | ID de trazabilidad end-to-end |
| `x-user-id` | Opcional | ID del usuario solicitante |

**Body:**

```json
{
  "sourceWalletId": "11111111-1111-1111-1111-111111111111",
  "destinationWalletId": "22222222-2222-2222-2222-222222222222",
  "amountCents": "5000",
  "sourceCurrency": "PEN",
  "destinationCurrency": "MXN",
  "sourceCountry": "PE",
  "destinationCountry": "MX"
}
```

**Respuesta 202 Accepted:**

```json
{
  "transferId": "3776681e-1bdf-43f6-bb28-d8aed0e66baf",
  "status": "PENDING",
  "_links": {
    "self": "/transfers/3776681e-1bdf-43f6-bb28-d8aed0e66baf"
  }
}
```

> La saga se ejecuta de forma asíncrona. Consultar estado con el GET.

---

### GET /transfers/:transferId — Estado de transferencia

Lee del read model en Redis (< 5ms).

**Respuesta 200:**

```json
{
  "transferId": "3776681e-...",
  "status": "COMPLETED",
  "sourceWalletId": "11111111-...",
  "destinationWalletId": "22222222-...",
  "amountCents": "5000",
  "sourceCurrency": "PEN",
  "destinationCurrency": "MXN",
  "exchangeRate": "0.20000000",
  "currentStep": "COMPLETED",
  "stepHistory": [...],
  "failureReason": null,
  "compensated": false,
  "receiptId": "c3c0a08b-...",
  "sagaEvents": [...],
  "completedAt": "2026-04-13T..."
}
```

**Estados posibles:**

| Status | Descripción |
|---|---|
| `PENDING` | Saga creada, por iniciar |
| `DEBIT_PENDING` | Debitando wallet origen |
| `CREDIT_PENDING` | Acreditando wallet destino |
| `FX_PENDING` | Liquidando tipo de cambio |
| `FX_AMBIGUOUS` | Timeout en FX — estado indeterminado, reintentando |
| `RECEIPT_PENDING` | Emitiendo comprobante |
| `COMPLETED` | Transferencia exitosa |
| `REVERSING` | Compensación en curso |
| `REVERSED` | Débito revertido |
| `FAILED` | Transferencia fallida |
| `MANUAL_REVIEW` | FX irresolvable — requiere intervención humana |

---

### GET /transfers/wallets/:walletId/balance — Balance de wallet

```json
{
  "walletId": "11111111-...",
  "balanceCents": "95000",
  "currency": "PEN",
  "version": 1
}
```

---

## Escenarios de prueba

### Wallets pre-cargadas

| Wallet ID | Owner | Balance | Moneda | País |
|---|---|---|---|---|
| `11111111-1111-1111-1111-111111111111` | user-peru-001 | 100,000 | PEN | PE |
| `22222222-2222-2222-2222-222222222222` | user-mexico-001 | 50,000 | MXN | MX |
| `33333333-3333-3333-3333-333333333333` | user-peru-002 | 200,000 | PEN | PE |
| `44444444-4444-4444-4444-444444444444` | user-mexico-002 | 10,000 | MXN | MX |

### Tasas de cambio (mock)

| De | A | Tasa |
|---|---|---|
| PEN | MXN | 0.2000 |
| PEN | USD | 0.2650 |
| MXN | PEN | 5.0000 |
| MXN | USD | 0.0580 |
| USD | PEN | 3.7700 |
| USD | MXN | 17.2400 |

---

### 1. Transferencia exitosa PEN → MXN

```bash
curl -X POST http://localhost:3000/api/v1/transfers \
  -H "Content-Type: application/json" \
  -H "x-idempotency-key: test-happy-001" \
  -H "x-correlation-id: req-001" \
  -d '{
    "sourceWalletId": "11111111-1111-1111-1111-111111111111",
    "destinationWalletId": "22222222-2222-2222-2222-222222222222",
    "amountCents": "5000",
    "sourceCurrency": "PEN",
    "destinationCurrency": "MXN",
    "sourceCountry": "PE",
    "destinationCountry": "MX"
  }'
```

Esperar ~3 segundos y consultar estado:

```bash
curl http://localhost:3000/api/v1/transfers/{transferId}
# Resultado esperado: status=COMPLETED, exchangeRate=0.20000000
```

---

### 2. Fondos insuficientes

```bash
curl -X POST http://localhost:3000/api/v1/transfers \
  -H "Content-Type: application/json" \
  -H "x-idempotency-key: test-insuf-001" \
  -d '{
    "sourceWalletId": "11111111-1111-1111-1111-111111111111",
    "destinationWalletId": "22222222-2222-2222-2222-222222222222",
    "amountCents": "9999999",
    "sourceCurrency": "PEN",
    "destinationCurrency": "MXN",
    "sourceCountry": "PE",
    "destinationCountry": "MX"
  }'
# Resultado esperado: status=FAILED, failureReason=INSUFFICIENT_FUNDS
```

---

### 3. Compensación automática (CreditWallet falla)

```bash
# 1. Bloquear wallet destino
docker exec desafiotecnico-postgres-1 psql -U yape -d yape_transfers \
  -c "UPDATE wallets SET status='BLOCKED' WHERE id='22222222-2222-2222-2222-222222222222';"

# 2. Crear transferencia
curl -X POST http://localhost:3000/api/v1/transfers \
  -H "Content-Type: application/json" \
  -H "x-idempotency-key: test-comp-001" \
  -d '{
    "sourceWalletId": "11111111-1111-1111-1111-111111111111",
    "destinationWalletId": "22222222-2222-2222-2222-222222222222",
    "amountCents": "5000",
    "sourceCurrency": "PEN",
    "destinationCurrency": "MXN",
    "sourceCountry": "PE",
    "destinationCountry": "MX"
  }'
# Resultado esperado: status=FAILED, compensated=true, balance origen restaurado

# 3. Desbloquear wallet
docker exec desafiotecnico-postgres-1 psql -U yape -d yape_transfers \
  -c "UPDATE wallets SET status='ACTIVE' WHERE id='22222222-2222-2222-2222-222222222222';"
```

---

### 4. Idempotencia (misma clave = mismo resultado)

```bash
# Primera llamada → crea transferencia
curl -X POST http://localhost:3000/api/v1/transfers \
  -H "x-idempotency-key: test-idempotent-001" \
  -H "Content-Type: application/json" \
  -d '{ ... }'

# Segunda llamada con la misma clave → retorna el mismo transferId sin crear duplicado
curl -X POST http://localhost:3000/api/v1/transfers \
  -H "x-idempotency-key: test-idempotent-001" \
  -H "Content-Type: application/json" \
  -d '{ ... }'
```

---

### 5. Timeout ambiguo de FX

```bash
# Configurar en .env: FX_PROVIDER_FAILURE_RATE=1
# Reiniciar la app y crear una transferencia
# → status=FX_AMBIGUOUS (el sistema no sabe si FX ejecutó)
# → reintenta automáticamente cada 5s hasta 3 veces
# → si no resuelve: status=MANUAL_REVIEW
```

---

## Resetear datos de prueba

```bash
docker exec desafiotecnico-postgres-1 psql -U yape -d yape_transfers -c "
TRUNCATE outbox_events, processed_events, saga_instances, transfers, transfer_read_model RESTART IDENTITY;
UPDATE wallets SET balance_cents = 100000, version = 0 WHERE id = '11111111-1111-1111-1111-111111111111';
UPDATE wallets SET balance_cents = 50000,  version = 0 WHERE id = '22222222-2222-2222-2222-222222222222';
UPDATE wallets SET balance_cents = 200000, version = 0 WHERE id = '33333333-3333-3333-3333-333333333333';
UPDATE wallets SET balance_cents = 10000,  version = 0 WHERE id = '44444444-4444-4444-4444-444444444444';
"
```

---

## Variables de entorno

| Variable | Default | Descripción |
|---|---|---|
| `DATABASE_URL` | `postgresql://yape:yape_secret@localhost:5432/yape_transfers` | PostgreSQL |
| `REDIS_URL` | `redis://localhost:6379` | Redis |
| `KAFKA_BROKERS` | `localhost:19092` | Redpanda brokers |
| `KAFKA_CLIENT_ID` | `yape-transfer-service` | Identificador del cliente Kafka |
| `FX_PROVIDER_FAILURE_RATE` | `0` | 0.0–1.0. Tasa de fallo simulado del FX |
| `FX_TIMEOUT_MS` | `5000` | Timeout del proveedor FX en ms |
| `FX_AMBIGUOUS_MAX_RETRIES` | `3` | Reintentos ante FX ambiguo |
| `FX_AMBIGUOUS_RETRY_INTERVAL_MS` | `5000` | Intervalo entre reintentos FX |
| `SAGA_OUTBOX_POLL_INTERVAL_MS` | `200` | Frecuencia del relay de outbox |
| `PORT` | `3000` | Puerto HTTP |

---

## Observabilidad

### Redpanda Console

```
http://localhost:8080
```

Permite ver mensajes en tópicos en tiempo real, consumer group offsets y lag.

### Logs estructurados

Todos los logs incluyen `correlationId`, `transferId` y `sagaId`:

```bash
# Filtrar logs de una transferencia específica
node dist/main | grep "transfer-uuid"
```

### Tópicos Kafka

| Tópico | Tipo | Descripción |
|---|---|---|
| `cmd.wallet.debit` | Comando | Débito de wallet |
| `cmd.wallet.credit` | Comando | Crédito de wallet |
| `cmd.wallet.reverse-debit` | Comando | Reverso de débito |
| `cmd.fx.settle` | Comando | Liquidación FX |
| `cmd.receipt.emit` | Comando | Emisión de comprobante |
| `evt.wallet.debited` | Evento | Débito confirmado |
| `evt.wallet.credited` | Evento | Crédito confirmado |
| `evt.fx.settled` | Evento | FX liquidado |
| `evt.transfer.completed` | Evento | Transferencia completada |
| `evt.transfer.failed` | Evento | Transferencia fallida |
| `projection.transfer.state` | Proyección | Actualización del read model |

---

## Troubleshooting

| Problema | Causa probable | Solución |
|---|---|---|
| `EADDRINUSE :3000` | Puerto en uso | `npx kill-port 3000` |
| Consumidores no conectan | Redpanda aún iniciando | Esperar 20-30s |
| Transfer siempre en PENDING | OutboxRelay no publica | Verificar logs del relay |
| `CONCURRENCY_CONFLICT` inesperado | Mensajes viejos en Kafka tras reset de DB | Ver sección siguiente |
| Read model retorna 404 | Lag del projector | Esperar 1-2s y reintentar |

### Resetear offsets de Kafka (mensajes viejos acumulados)

```bash
# Esperar ~35s para que expiren las sesiones activas, luego:
for GROUP in transfer-orchestrator wallet-service fx-service receipt-service read-model-projector; do
  docker exec desafiotecnico-redpanda-1 rpk group seek $GROUP --to end
done
```

---

## Stack técnico

| Tecnología | Versión | Rol |
|---|---|---|
| NestJS | 10 | Framework HTTP + DI |
| TypeScript | 5.3 | Lenguaje (strict mode) |
| PostgreSQL | 16 | Write side + read model durable |
| Redis | 7 | Read model cache (CQRS) |
| Redpanda | v23.3 | Broker Kafka-compatible (sin ZooKeeper) |
| KafkaJS | 2.2 | Cliente Kafka |
| TypeORM | 0.3 | ORM + optimistic locking |
| ioredis | 5.3 | Cliente Redis |

---

## Documentación adicional

- [ARCHITECTURE.md](./ARCHITECTURE.md) — Architecture Decision Records (ADR): decisiones de diseño, alternativas descartadas y trade-offs
- [MANUAL.md](./MANUAL.md) — Manual de uso detallado con todos los endpoints y ejemplos
- [postman_collection.json](./postman_collection.json) — Colección Postman lista para importar
