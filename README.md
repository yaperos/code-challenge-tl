# Wallet Transfer — Distributed Saga

**Yape Code Challenge — Challenge 2**  
Stack: NestJS · Kafka · PostgreSQL · Docker Compose

---

## El challenge

Transferir fondos entre wallets de forma atómica sin transacciones distribuidas. La implementación debe ser segura para replay desde cualquier paso, compensar en caso de fallo, y servir un read model CQRS que refleje el estado actual de cada transferencia.

**Decisiones clave:**
- **Orquestación** sobre coreografía — estado de saga explícito y centralizado
- **State machine hand-rolled** sobre Temporal — demuestra los fundamentos sin infraestructura extra  
- **PostgreSQL** con `SELECT FOR UPDATE` para concurrencia de wallets — balance negativo imposible
- **`transfer.updated`** como evento de proyección — el query-service es un projector tonto sin lógica de negocio
- **`string`** para cantidades monetarias en wire format — `BigInt` no es JSON-serializable

El razonamiento completo de cada decisión y sus alternativas rechazadas está en [`ADR.md`](./ADR.md).

---

## Arquitectura

```
POST /transfers
      │
      ▼
 ┌─────────────┐    wallet.debit.cmd      ┌───────────────┐
 │ Orchestrator│ ────────────────────────▶│ Wallet Service│
 │  (port 3001)│ ◀────────────────────── │               │
 └─────────────┘  wallet.debit.succeeded  └───────────────┘
       │
       │ wallet.credit.cmd
       ▼
 ┌───────────────┐    fx.settle.cmd      ┌────────────┐
 │ Wallet Service│──────────────────────▶│ FX Service │
 └───────────────┘◀──────────────────── └────────────┘
                    fx.settled                │
                                              │ receipt.emit.cmd
                                              ▼
                                    ┌─────────────────┐
                                    │ Receipt Service  │
                                    └─────────────────┘
                                              │ receipt.emitted
                                              ▼
                                    ┌─────────────────┐
                                    │  Orchestrator   │ ──▶ transfer.updated (×5)
                                    └─────────────────┘
                                                              │
                                                              ▼
                                                    ┌──────────────────┐
                                                    │  Query Service   │
                                                    │   (port 3005)    │
                                                    └──────────────────┘

GET /transfers/:sagaId ──────────────────────────────────▶ { status: "COMPLETED", ... }
```

### Estados del saga

```
PENDING ──[debit ok]──▶ DEBITED ──[credit ok]──▶ CREDITED ──[fx ok]──▶ FX_SETTLED ──[receipt ok]──▶ COMPLETED
   │                       │                         │
   │[debit fail]           │[credit fail]            │[fx fail]
   ▼                       ▼                         ▼
FAILED              COMPENSATING              COMPENSATING
                          │                         │
                   [reverse ok]             [reverse ok]
                          ▼                         ▼
                       FAILED                    FAILED

                                         [fx timeout]
                                              ▼
                                          AMBIGUOUS  ← requiere reconciliación manual
```

---

## Requisitos previos

- Docker Desktop con Docker Compose v2
- Node.js 22 LTS (solo para ejecutar tests — no necesario para levantar el sistema)
- Puerto 3001, 3005, 4000, 5432, 9092 libres

---

## Levantar el sistema

```bash
# 1. Clonar el repositorio
git clone <repo-url>
cd wallet-transfer-saga

# 2. Construir la imagen base (instala todas las dependencias dentro de Docker)
#    Solo necesario la primera vez o tras cambios en package.json
docker build -t wallet-transfer-saga-base -f Dockerfile.base .

# 3. Construir los 5 servicios
docker compose build

# 4. Levantar todo (Kafka, PostgreSQL, fx-mock, 5 servicios)
docker compose up -d

# Esperar ~30 segundos para que Kafka se estabilice y los topics se creen
# Los servicios tienen healthchecks — kafka-init crea los 14 topics antes de arrancar los servicios
# db-seed inserta las wallets de prueba tras que TypeORM cree las tablas
```

Verificar que todos los servicios están corriendo:

```bash
docker compose ps
```

Debes ver los siguientes servicios con status `Up` o `Exited (0)`:

| Servicio | Puerto | Notas |
|----------|--------|-------|
| `kafka` | 9092 | Broker principal |
| `zookeeper` | 2181 | Coordinador de Kafka |
| `postgres` | 5432 | Base de datos compartida |
| `fx-mock` | 4000 | API FX simulada (rate: 3.72, delay: 300ms) |
| `kafka-init` | — | Crea los 14 topics y termina (`Exited 0`) |
| `db-seed` | — | Inserta wallets de prueba y termina (`Exited 0`) |
| `orchestrator` | 3001 | State machine + HTTP API |
| `wallet-service` | — | Debit / Credit / ReverseDebit |
| `fx-service` | — | Settlement FX con timeout |
| `receipt-service` | — | Emisión de comprobantes |
| `query-service` | 3005 | CQRS read model |

---

## Wallets de prueba

El servicio `db-seed` inserta automáticamente dos wallets al arrancar:

| Wallet ID | Balance inicial | Moneda |
|-----------|----------------|--------|
| `a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11` | 100.00 PEN (10000 centavos) | PEN |
| `b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22` | 50.00 PEN (5000 centavos) | PEN |

---

## Flujo completo — Happy path

### 1. Iniciar una transferencia

**Linux/macOS (curl):**
```bash
curl -s -X POST http://localhost:3001/transfers \
  -H "Content-Type: application/json" \
  -d '{
    "debitWalletId":  "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11",
    "creditWalletId": "b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22",
    "amount": 10,
    "currency": "PEN"
  }'
```

**Windows (PowerShell):**
```powershell
$body = @{
    debitWalletId  = "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11"
    creditWalletId = "b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22"
    amount         = 10.50
    currency       = "USD"
} | ConvertTo-Json

Invoke-RestMethod -Uri http://127.0.0.1:3001/transfers -Method POST -ContentType "application/json" -Body $body
```

Respuesta inmediata:
```json
{ "sagaId": "3b0e844c-e1a7-41f3-8ee5-9588a1bb6bd6" }
```

### 2. Consultar el estado

**Linux/macOS:**
```bash
curl -s http://localhost:3005/transfers/3b0e844c-e1a7-41f3-8ee5-9588a1bb6bd6
```

**Windows (PowerShell):**
```powershell
Invoke-RestMethod -Uri http://127.0.0.1:3005/transfers/3b0e844c-e1a7-41f3-8ee5-9588a1bb6bd6
```

El saga completa en ~1 segundo. La respuesta final:

```json
{
  "sagaId": "3b0e844c-e1a7-41f3-8ee5-9588a1bb6bd6",
  "status": "COMPLETED",
  "debitWalletId":  "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11",
  "creditWalletId": "b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22",
  "amount": 10,
  "currency": "PEN",
  "fxRate": 3.72,
  "receiptId": "0bff698a-b86d-48d3-b88f-7d9198a31a48",
  "failureReason": null,
  "updatedAt": "2026-04-12T02:04:31.478Z",
  "_consistency": {
    "model": "eventual",
    "eventVersion": 5
  }
}
```

`eventVersion: 5` confirma que se proyectaron los 5 eventos de estado: `PENDING → DEBITED → CREDITED → FX_SETTLED → COMPLETED`.

---

## Flujo de fallo — Compensación

Para disparar una compensación, intenta debitar más de lo disponible:

```bash
curl -s -X POST http://localhost:3001/transfers \
  -H "Content-Type: application/json" \
  -d '{
    "debitWalletId":  "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11",
    "creditWalletId": "b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22",
    "amount": 9999,
    "currency": "PEN"
  }'
```

El wallet-service detecta fondos insuficientes, emite `wallet.debit.failed`. El orquestador transiciona a `FAILED` (sin compensación porque el débito no se ejecutó):

```json
{
  "status": "FAILED",
  "failureReason": "INSUFFICIENT_FUNDS",
  "_consistency": { "model": "eventual", "eventVersion": 2 }
}
```

Para una compensación real (debit ok → credit falla → reverse-debit), necesitarías un wallet de crédito bloqueado — la compensación `COMPENSATING → FAILED` se puede testear modificando el wallet de crédito directamente en la DB.

---

## Verificar el flujo en Kafka

Confirmar que todos los topics tienen mensajes tras una transferencia exitosa:

```bash
docker exec wallet-transfer-saga-kafka-1 \
  kafka-run-class kafka.tools.GetOffsetShell \
  --broker-list localhost:9092 2>/dev/null | grep -v "^__" | grep -v ":0$" | sort
```

Resultado esperado para un saga completo:

```
fx.settle.cmd:0:1
fx.settled:0:1
receipt.emit.cmd:0:1
receipt.emitted:0:1
transfer.updated:0:5
wallet.credit.cmd:0:1
wallet.credit.succeeded:0:1
wallet.debit.cmd:0:1
wallet.debit.succeeded:0:1
```

---

## Tests

### Ejecutar todos los tests

```bash
# Desde la raíz del monorepo
npm test
```

Resultado esperado:
```
Test Suites: 4 passed, 4 total
Tests:       35 passed, 35 total
```

### Suites incluidas

| Suite | Archivo | Tests |
|-------|---------|-------|
| State machine | `apps/orchestrator/test/transfer-saga.orchestrator.spec.ts` | 7 |
| Wallet service | `apps/wallet-service/test/wallet.service.spec.ts` | 16 |
| FX service | `apps/fx-service/test/fx.service.spec.ts` | 6 |
| Money helper | `libs/helpers/money.helper.spec.ts` | 6 |

### Qué cubren los tests

**Orchestrator (`transfer-saga.orchestrator.spec.ts`):**
- `start()` persiste la saga y emite `DebitWallet`
- `onDebitSucceeded()` transiciona a `DEBITED` y emite `CreditWallet`
- `onDebitSucceeded()` es idempotente — si la transición falla (evento duplicado), no emite el siguiente comando
- `onDebitFailed()` transiciona a `FAILED` sin emitir compensación
- `onCreditFailed()` transiciona a `COMPENSATING` y emite `ReverseDebit`
- `onFxAmbiguous()` transiciona a `AMBIGUOUS` sin emitir `ReverseDebit`
- `onReceiptEmitted()` transiciona a `COMPLETED`
- Eventos out-of-order (saga no encontrada) se ignoran sin lanzar error

**Wallet service (`wallet.service.spec.ts`):**
- Debit exitoso actualiza balance
- `INSUFFICIENT_FUNDS` lanzado cuando `amount > balance`
- Credit exitoso incrementa balance
- Reverse-debit restaura balance
- Idempotencia: operación duplicada (misma `idempotency_key`) no muta el balance
- Concurrencia: mock de transacciones concurrentes

**FX service (`fx.service.spec.ts`):**
- Rate retornado cuando API responde dentro del timeout
- `fx.failed` emitido cuando API responde con error HTTP
- `fx.ambiguous` emitido cuando API supera el timeout

**Money helper (`money.helper.spec.ts`):**
- `toCents` / `fromCents` sin pérdida de precisión
- `subtractMoney` lanza `INSUFFICIENT_FUNDS` correctamente
- `addMoney` acumula sin overflow

---

## Resetear el entorno

```bash
# Detener todos los contenedores y eliminar volúmenes (DB + estado Kafka)
docker compose down -v

# Volver a levantar desde cero
docker compose up -d
```

---

## Estructura del proyecto

```
wallet-transfer-saga/
├── apps/
│   ├── orchestrator/      # State machine + POST /transfers (port 3001)
│   ├── wallet-service/    # Debit / Credit / ReverseDebit con SELECT FOR UPDATE
│   ├── fx-service/        # Settlement FX con timeout y estado ambiguo
│   ├── receipt-service/   # Emisión y persistencia de comprobantes
│   └── query-service/     # CQRS read model + GET /transfers/:id (port 3005)
├── libs/
│   ├── contracts/         # Contratos Kafka: topics, commands, events (source of truth)
│   ├── common/            # Interfaces ISagaStep / ICompensable, filter, interceptor
│   └── helpers/           # money.helper (BigInt), saga-id, idempotency-key
├── scripts/
│   └── seed.sql           # Wallets de prueba (referencia — insertadas por db-seed en compose)
├── docker-compose.yml
├── Dockerfile.base        # Imagen base monorepo con node_modules
├── .env.example           # Variables de entorno (leídas directamente por compose)
└── ADR.md                 # Architecture Decision Record — todas las decisiones con código
```

---

## Limitaciones conocidas

- **Sin outbox transaccional**: el estado del saga puede guardarse en DB sin que el mensaje Kafka correspondiente se envíe (ventana de fallo entre las dos operaciones). Documentado en ADR-008.
- **Una partición Kafka por tópico**: sin escalado horizontal de consumers por diseño del challenge.
- **Instancia PostgreSQL compartida**: en producción cada servicio tendría su propia DB. La separación lógica existe (conexiones TypeORM separadas, entidades distintas).
- **Estado `AMBIGUOUS` sin resolución automática**: requiere un job de reconciliación externo.
- **Sin autenticación en los endpoints HTTP**.

---

## Con más tiempo

1. **Outbox pattern** para eliminar la ventana entre persistencia y emit de Kafka
2. **Dead letter topics** con alertas y UI de reprocesamiento  
3. **Integration tests** con `testcontainers` (Postgres + Kafka reales en Docker)
4. **Job de reconciliación** para sagas en estado `AMBIGUOUS`
5. **DB por servicio** — cada microservicio con su propia instancia PostgreSQL
