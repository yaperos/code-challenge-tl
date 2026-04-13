# Yape Transfer Service — Manual de Uso

Sistema de transferencia distribuida entre wallets en distintos países implementado con saga orchestration, Kafka, CQRS y PostgreSQL.

---

## Requisitos previos

| Herramienta | Versión mínima |
|-------------|---------------|
| Node.js     | 20+           |
| Docker      | 24+           |
| Docker Compose | v2+        |
| npm         | 9+            |

---

## Inicio rápido

### 1. Clonar e instalar dependencias

```bash
cd DesafioTecnico
npm install
```

### 2. Levantar la infraestructura (PostgreSQL + Redis + Redpanda)

```bash
docker compose up -d postgres redis redpanda
```

Verifica que los 3 servicios estén **healthy**:
```bash
docker compose ps
```

Espera unos 20-30 segundos hasta que Redpanda esté completamente inicializado.

### 3. Compilar y levantar la aplicación

```bash
npm run build
node dist/main
```

O en modo watch (desarrollo):
```bash
npm run start:dev
```

Salida esperada al arrancar:
```
🚀 Yape Transfer Service running on port 3000
📖 API prefix: /api/v1
[ConsumerGroup] Consumer has joined the group (×5 veces — uno por cada servicio)
```

### 4. Con Docker Compose completo (app incluida)

```bash
docker compose up --build
```

---

## Endpoints

### Base URL
```
http://localhost:3000/api/v1
```

---

### POST /transfers — Crear transferencia

**Headers requeridos:**

| Header | Descripción | Ejemplo |
|--------|-------------|---------|
| `x-idempotency-key` | Clave única del cliente para evitar duplicados | `order-uuid-001` |
| `x-correlation-id` | ID de trazabilidad end-to-end (opcional) | `req-abc-123` |
| `x-user-id` | ID del usuario que solicita (opcional) | `user-001` |
| `Content-Type` | Siempre `application/json` | |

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

| Campo | Tipo | Descripción |
|-------|------|-------------|
| `sourceWalletId` | UUID | Wallet origen |
| `destinationWalletId` | UUID | Wallet destino |
| `amountCents` | string numérico | Monto en centavos/unidad mínima |
| `sourceCurrency` | string 3 chars | Código ISO de moneda origen |
| `destinationCurrency` | string 3 chars | Código ISO de moneda destino |
| `sourceCountry` | string 2 chars | Código ISO de país origen |
| `destinationCountry` | string 2 chars | Código ISO de país destino |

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

> La respuesta es inmediata (202). La saga se ejecuta de forma asíncrona. Usa el GET para consultar el estado final.

---

### GET /transfers/:transferId — Estado de transferencia

Lee del **Read Model** (CQRS read side). Tiempo de respuesta < 5ms desde Redis.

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
  "sourceCountry": "PE",
  "destinationCountry": "MX",
  "currentStep": "EMIT_RECEIPT",
  "stepHistory": [
    { "step": "DEBIT_WALLET",  "status": "STARTED",   "occurredAt": "..." },
    { "step": "CREDIT_WALLET", "status": "STARTED",   "occurredAt": "..." },
    { "step": "SETTLE_FX",     "status": "COMPLETED", "occurredAt": "..." },
    { "step": "EMIT_RECEIPT",  "status": "STARTED",   "occurredAt": "..." },
    { "step": "COMPLETED",     "status": "COMPLETED", "occurredAt": "..." }
  ],
  "failureReason": null,
  "compensated": false,
  "receiptId": "c3c0a08b-...",
  "sagaEvents": [...],
  "createdAt": "2026-04-13T...",
  "updatedAt": "2026-04-13T...",
  "completedAt": "2026-04-13T..."
}
```

**Estados posibles del campo `status`:**

| Status | Descripción |
|--------|-------------|
| `PENDING` | Transferencia creada, saga por iniciar |
| `DEBIT_PENDING` | Procesando débito en wallet origen |
| `CREDIT_PENDING` | Procesando crédito en wallet destino |
| `FX_PENDING` | Liquidando tipo de cambio |
| `FX_AMBIGUOUS` | Timeout en FX, estado indeterminado |
| `RECEIPT_PENDING` | Emitiendo comprobante |
| `COMPLETED` | Transferencia exitosa |
| `REVERSING` | Compensación en curso |
| `REVERSED` | Compensación completada |
| `FAILED` | Transferencia fallida |
| `MANUAL_REVIEW` | Requiere intervención humana |

---

### GET /transfers/wallets/:walletId/balance — Balance de wallet

Útil para verificar saldos durante pruebas.

**Respuesta:**
```json
{
  "walletId": "11111111-...",
  "balanceCents": "95000",
  "currency": "PEN",
  "version": 1
}
```

---

## Wallets de prueba (pre-cargadas)

| Wallet ID | Owner | Balance inicial | Moneda | País |
|-----------|-------|----------------|--------|------|
| `11111111-1111-1111-1111-111111111111` | user-peru-001 | 100,000 | PEN | PE |
| `22222222-2222-2222-2222-222222222222` | user-mexico-001 | 50,000 | MXN | MX |
| `33333333-3333-3333-3333-333333333333` | user-peru-002 | 200,000 | PEN | PE |
| `44444444-4444-4444-4444-444444444444` | user-mexico-002 | 10,000 | MXN | MX |

---

## Tasas de cambio disponibles (mock)

| De | A | Tasa |
|----|---|------|
| PEN | MXN | 0.2000 |
| PEN | USD | 0.2650 |
| MXN | PEN | 5.0000 |
| MXN | USD | 0.0580 |
| USD | PEN | 3.7700 |
| USD | MXN | 17.2400 |

---

## Ejemplos con curl

### Transferencia exitosa PEN → MXN

```bash
curl -X POST http://localhost:3000/api/v1/transfers \
  -H "Content-Type: application/json" \
  -H "x-idempotency-key: mi-transfer-001" \
  -H "x-correlation-id: req-001" \
  -H "x-user-id: user-peru-001" \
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

Consultar estado (esperar ~3-5 segundos):
```bash
curl http://localhost:3000/api/v1/transfers/{transferId}
```

### Probar idempotencia (mismo resultado con misma clave)

```bash
# Segunda llamada con la misma x-idempotency-key retorna el mismo transferId
curl -X POST http://localhost:3000/api/v1/transfers \
  -H "x-idempotency-key: mi-transfer-001" \
  ...
```

### Probar fondo insuficiente

```bash
curl -X POST http://localhost:3000/api/v1/transfers \
  -H "x-idempotency-key: insuf-test-001" \
  -H "Content-Type: application/json" \
  -d '{
    "sourceWalletId": "11111111-1111-1111-1111-111111111111",
    "destinationWalletId": "22222222-2222-2222-2222-222222222222",
    "amountCents": "9999999",
    "sourceCurrency": "PEN",
    "destinationCurrency": "MXN",
    "sourceCountry": "PE",
    "destinationCountry": "MX"
  }'
```
Resultado esperado: `status: FAILED`, `failureReason: INSUFFICIENT_FUNDS`

### Probar compensación (CreditWallet falla)


```bash
# Setear todo
 docker exec desafiotecnico-postgres-1 psql -U yape -d yape_transfers -c " TRUNCATE outbox_events, processed_events, saga_instances, transfers, transfer_read_model RESTART IDENTITY;  UPDATE wallets SET balance_cents = 100000, version = 0 WHERE id = '11111111-1111-1111-1111-111111111111';UPDATE wallets SET balance_cents = 50000,  version = 0 WHERE id = '22222222-2222-2222-2222-222222222222';"


# 1. Bloquear wallet destino
docker exec desafiotecnico-postgres-1 psql -U yape -d yape_transfers \
  -c "UPDATE wallets SET status='BLOCKED' WHERE id='22222222-2222-2222-2222-222222222222';"
docker exec desafiotecnico-postgres-1 psql -U yape -d yape_transfers -c "UPDATE wallets SET status='BLOCKED' WHERE id='22222222-2222-2222-2222-222222222222';"


# 2. Crear transferencia
curl -X POST http://localhost:3000/api/v1/transfers \
  -H "x-idempotency-key: comp-test-001" \
  -H "Content-Type: application/json" \
  -d '{
    "sourceWalletId": "11111111-1111-1111-1111-111111111111",
    "destinationWalletId": "22222222-2222-2222-2222-222222222222",
    "amountCents": "5000",
    "sourceCurrency": "PEN",
    "destinationCurrency": "MXN",
    "sourceCountry": "PE",
    "destinationCountry": "MX"
  }'

# 3. Verificar: status=FAILED, compensated=true, balance origen restaurado
# 4. Desbloquear wallet
docker exec desafiotecnico-postgres-1 psql -U yape -d yape_transfers \
  -c "UPDATE wallets SET status='ACTIVE' WHERE id='22222222-2222-2222-2222-222222222222';"
```

### Probar timeout ambiguo de FX

```bash
# Configura en .env: FX_PROVIDER_FAILURE_RATE=1 (100% de fallos simulados)
# Reinicia la app y crea una transferencia
# Resultado: status=FX_AMBIGUOUS → luego resuelve automáticamente
```

---

## Variables de entorno

| Variable | Descripción | Default |
|----------|-------------|---------|
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://yape:yape_secret@localhost:5432/yape_transfers` |
| `REDIS_URL` | Redis URL | `redis://localhost:6379` |
| `KAFKA_BROKERS` | Brokers Kafka separados por coma | `localhost:19092` |
| `KAFKA_CLIENT_ID` | ID del cliente Kafka | `yape-transfer-service` |
| `KAFKA_GROUP_ID_ORCHESTRATOR` | Consumer group del orquestador | `transfer-orchestrator` |
| `KAFKA_GROUP_ID_WALLET` | Consumer group del wallet service | `wallet-service` |
| `KAFKA_GROUP_ID_FX` | Consumer group del FX service | `fx-service` |
| `KAFKA_GROUP_ID_RECEIPT` | Consumer group del receipt service | `receipt-service` |
| `KAFKA_GROUP_ID_READ_MODEL` | Consumer group del read model | `read-model-projector` |
| `FX_PROVIDER_FAILURE_RATE` | 0.0-1.0. Tasa de fallo simulado del FX (0=nunca falla) | `0` |
| `FX_TIMEOUT_MS` | Timeout del proveedor FX en ms | `5000` |
| `FX_AMBIGUOUS_MAX_RETRIES` | Reintentos ante FX ambiguo | `3` |
| `FX_AMBIGUOUS_RETRY_INTERVAL_MS` | Intervalo entre reintentos FX ambiguos | `5000` |
| `SAGA_OUTBOX_POLL_INTERVAL_MS` | Frecuencia del relay de outbox en ms | `200` |
| `PORT` | Puerto HTTP | `3000` |

---

## Observabilidad

### Redpanda Console (UI de Kafka)

```
http://localhost:8080
```

Permite:
- Ver mensajes en todos los tópicos en tiempo real
- Ver consumer group offsets y lag
- Inspeccionar payloads de eventos

### Logs estructurados

Todos los logs incluyen `correlationId`, `transferId` y `sagaId` para trazabilidad end-to-end.

Filtrar logs de una saga específica:
```bash
# Linux/Mac
node dist/main 2>&1 | grep "transfer-uuid"

# Windows PowerShell
node dist/main | Select-String "transfer-uuid"
```

---

## Gestión de la base de datos

### Reiniciar datos de prueba

```bash
docker exec desafiotecnico-postgres-1 psql -U yape -d yape_transfers -c "
TRUNCATE outbox_events, processed_events, saga_instances, transfers, transfer_read_model RESTART IDENTITY;
UPDATE wallets SET balance_cents = 100000, version = 0 WHERE id = '11111111-1111-1111-1111-111111111111';
UPDATE wallets SET balance_cents = 50000,  version = 0 WHERE id = '22222222-2222-2222-2222-222222222222';
UPDATE wallets SET balance_cents = 200000, version = 0 WHERE id = '33333333-3333-3333-3333-333333333333';
UPDATE wallets SET balance_cents = 10000,  version = 0 WHERE id = '44444444-4444-4444-4444-444444444444';
"
```

### Ver estado de todas las sagas activas

```bash
docker exec desafiotecnico-postgres-1 psql -U yape -d yape_transfers -c "
SELECT id, status, current_step, created_at
FROM saga_instances
WHERE status NOT IN ('COMPLETED','FAILED')
ORDER BY created_at DESC;
"
```

### Ver eventos en el outbox (pendientes)

```bash
docker exec desafiotecnico-postgres-1 psql -U yape -d yape_transfers -c "
SELECT topic, partition_key, status, created_at
FROM outbox_events
WHERE status = 'PENDING'
ORDER BY created_at;
"
```

---

## Resetear Kafka consumer offsets

Si hay mensajes viejos acumulados en los tópicos que causan procesamiento inesperado:

```bash
# Esperar ~35s para que expiren las sesiones activas, luego:
for GROUP in transfer-orchestrator wallet-service fx-service receipt-service read-model-projector; do
  docker exec desafiotecnico-redpanda-1 rpk group seek $GROUP --to end
done
```

---

## Detener el sistema

```bash
# Detener solo la infraestructura
docker compose down

# Detener e borrar volúmenes (datos perdidos)
docker compose down -v
```

---

## Arquitectura resumida

```
POST /transfers
     ↓ 202 Accepted
TransferOrchestrator ──outbox──► Kafka
                                   ↓
                          WalletService (debit)
                                   ↓ evt.WalletDebited
                          Orchestrator ──► WalletService (credit)
                                   ↓ evt.WalletCredited
                          Orchestrator ──► FXService
                                   ↓ evt.FXSettled
                          Orchestrator ──► ReceiptService
                                   ↓ evt.ReceiptEmitted
                          Orchestrator ──► TransferCompleted
                                   ↓
                          ReadModelProjector ──► Redis + PostgreSQL
                                   ↓
GET /transfers/:id ◄── Redis (< 5ms)
```

**Compensación automática** cuando CreditWallet falla:
```
CreditWallet FALLA → Orchestrator emite ReverseDebit
                   → WalletService revierte el débito
                   → Transfer marcada FAILED con compensated=true
```

---

## Troubleshooting

| Problema | Causa probable | Solución |
|----------|---------------|----------|
| App no levanta, error `EADDRINUSE :3000` | Puerto en uso por proceso anterior | `npx kill-port 3000` |
| Consumidores no se conectan | Redpanda aún iniciando | Esperar 20-30s, Redpanda tarda en preparar el group coordinator |
| Transfer siempre en PENDING | Outbox events no se publican | Verificar que la app esté corriendo y logs del OutboxRelay |
| `CONCURRENCY_CONFLICT` inesperado | Mensajes viejos en Kafka siendo reprocessados | Resetear offsets al final del tópico (ver sección anterior) |
| Read model retorna 404 | Lag del projector | Esperar 1-2s y reintentar; verificar consumer group `read-model-projector` |
| Docker falla al crear tópicos | Redpanda sin suficiente memoria | Verificar `--memory 1G` en docker-compose.yml |
