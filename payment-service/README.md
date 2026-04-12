# Payment Settlement Pipeline

## Requisitos previos

- **Node.js 20+** y npm
- **Docker** y **Docker Compose**

## Cómo ejecutar

### 1. Instalar dependencias

```bash
cd payment-service
npm install
```

### 2. Levantar infraestructura

Desde la raíz del repositorio:

```bash
docker compose up -d
```

Verificar que los contenedores estén saludables:

```bash
docker ps
```

Deben aparecer: `yape-postgres`, `yape-kafka`, `yape-zookeeper` con estado `healthy` o `Up`.

### 3. Iniciar la aplicación NestJS

```bash
cd payment-service
npm run start:dev
```

Esperar hasta ver en consola:

```
All Kafka consumers started.
Payment service running on port 3000
```

### 4. Iniciar el Outbox Relay (en otra terminal)

```bash
cd payment-service
npm run relay
```

Debe mostrar:

```
[OutboxRelay] Connected to PostgreSQL.
[OutboxRelay] Connected to Kafka.
```

---

## Validación de los entregables

### 1. Transactional Outbox — Crear un pago

```bash
# PowerShell
$body = '{"amount": 150.50, "currency": "PEN", "sourceCountry": "PE", "destinationCountry": "MX", "senderId": "user-001", "receiverId": "user-002"}'
Invoke-RestMethod -Uri http://localhost:3000/payments -Method POST -ContentType "application/json" -Body $body | ConvertTo-Json
```

```bash
# curl
curl -X POST http://localhost:3000/payments \
  -H "Content-Type: application/json" \
  -d '{"amount": 150.50, "currency": "PEN", "sourceCountry": "PE", "destinationCountry": "MX", "senderId": "user-001", "receiverId": "user-002"}'
```

**Qué validar:**

- La respuesta retorna `"status": "pending"` con un `id` UUID.
- En la terminal de NestJS aparece: `Payment <id> created with outbox entry. Awaiting relay.`
- En la terminal del relay aparece: `Published event <id> (payment.created) to payment.created.v1`
- El pago y el outbox entry se escriben en una sola transacción de base de datos. Kafka **nunca** se llama dentro de la transacción.

### 2. Consumers idempotentes — Verificar procesamiento

En la terminal de NestJS deben aparecer los logs de los consumers:

```
Payment <id>: risk score = X.XX
Payment <id>: fraud check passed.
Ledger: DEBIT sender=user-001 amount=150.5 PEN
Ledger: CREDIT receiver=user-002 amount=150.5 PEN
Notification sent for payment <id>
```

**Qué validar:**

- Enviar el mismo evento dos veces no produce efectos duplicados. La idempotencia está en el lado del consumidor, usando la tabla `processed_events` con clave `(eventId, consumerName)`.
- Si el relay publica el mismo evento más de una vez, los consumers lo detectan y muestran: `Event <id> already processed by <Consumer>. Skipping.`

### 3. DLT Handler — Verificar manejo de fallos

Los consumers reintentan hasta 3 veces. Si agotan los reintentos, emiten un evento compensatorio al Dead Letter Topic (`payment.created.v1.dlt`). Los mensajes fallidos nunca se pierden silenciosamente.

**Qué validar:**

- En caso de fallo, la terminal de NestJS muestra: `Emitting to DLT: payment <id>, reason: ...`
- El campo `consumerAcks` del pago refleja `"failed"` para el consumer que falló.

### 4. Status query endpoint — Consultar estado del pago

```bash
# PowerShell
Invoke-RestMethod -Uri http://localhost:3000/payments/<payment-id> -Method GET | ConvertTo-Json -Depth 5
```

```bash
# curl
curl http://localhost:3000/payments/<payment-id>
```

**Qué validar:**

- Inmediatamente después del POST, el status es `"pending"`.
- Después de ~3 segundos, el status cambia a `"settled"` (si ambos consumers fueron exitosos) o `"failed"` (si alguno falló).
- La respuesta incluye `consumerAcks` con el estado individual de cada consumer (`fraud`, `ledger`).
- El campo `_consistency` documenta explícitamente que el endpoint es eventualmente consistente.

Ejemplo de respuesta exitosa:

```json
{
  "id": "e1a7d86f-...",
  "status": "settled",
  "consumerAcks": {
    "fraud": "success",
    "ledger": "success"
  },
  "_consistency": {
    "model": "eventual",
    "note": "Status reflects the last known state. There may be a delay between event processing and status update."
  }
}
```

---

## Detener el entorno

```bash
# Detener contenedores
docker compose down

# Detener contenedores y eliminar volúmenes (empezar limpio)
docker compose down -v
```
