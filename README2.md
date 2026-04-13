# Payment Settlement Pipeline

Pipeline distribuido de pagos construido con **NestJS**, **PostgreSQL**, **Kafka** y **Docker Compose**, aplicando los patrones de:

- **Transactional Outbox**
- **Outbox Relay**
- **Consumers idempotentes**
- **Consistencia eventual**
- **Manejo explícito de errores y Dead Letter handling**

---

# 1. Objetivo del proyecto

El objetivo es implementar el **Challenge 1 — Payment settlement pipeline**.

Se modela un flujo donde un pago:

1. Se crea vía API,
2. Se persiste en base de datos,
3. Se genera un evento en una **outbox table** dentro de la misma transacción,
4. un proceso separado (**outbox-relay**) publica ese evento en Kafka,
5. distintos consumers lo procesan:
   - `fraud-consumer`
   - `ledger-consumer`
   - `notify-consumer`
6. una lógica de agregación decide si el pago termina en:
   - `pending`
   - `settled`
   - `failed`

---

# 2. Conceptos clave implementados

## 2.1 Transactional Outbox
La API **no publica directamente a Kafka dentro de la transacción de base de datos**.

En lugar de eso, en una misma transacción local PostgreSQL se escriben:

- el registro del pago
- los pasos de procesamiento iniciales
- el evento en la tabla `outbox_events`

Esto evita inconsistencias como:

- pago guardado pero evento perdido
- evento publicado pero pago no persistido

---

## 2.2 Outbox Relay
El **outbox-relay** es un proceso separado que:

- busca eventos `pending` en `outbox_events`
- los publica a Kafka
- marca esos eventos como `published`

Es el puente entre:
- PostgreSQL
- Kafka

---

## 2.3 Consumers idempotentes
Los consumers usan la tabla `processed_events` para evitar efectos duplicados.

La clave lógica de idempotencia es:

- `consumer_name`
- `event_id`

Así, aunque Kafka redeliver un evento o el relay lo publique más de una vez, el consumer no repite side effects observables.

---

## 2.4 Consistencia eventual
Un pago **no se marca como `settled` inmediatamente** al crearse.

Comienza como:

- `pending`

y luego, conforme los consumers terminan, puede pasar a:

- `settled`
- `failed`

---

## 2.5 Dead Letter handling
Cuando el procesamiento técnico falla repetidamente en fraude:

- se inserta una fila en `dead_letter_events`
- el paso `fraud` se marca como `failed`
- el pago se recomputa y termina en `failed`
- además se emite `payment.failed.v1`

---

# 3. Arquitectura general

## Procesos
El sistema se divide en estos procesos:

- `payment-api`
- `outbox-relay`
- `fraud-consumer`
- `ledger-consumer`
- `notify-consumer`

## Flujo resumido

1. Cliente llama `POST /payments`
2. `payment-api` inserta:
   - `payments`
   - `payment_processing_steps`
   - `outbox_events`
3. `outbox-relay` publica `payment.created.v1`
4. `fraud-consumer`, `ledger-consumer`, `notify-consumer` consumen el evento
5. `fraud` y `ledger` determinan el estado final del pago
6. `notify` es side effect no bloqueante

---

# 4. Stack tecnológico

- **Node.js 20+**
- **NestJS**
- **TypeScript**
- **PostgreSQL**
- **Kafka**
- **Docker Compose**
- **TypeORM**

---

# 5. Estructura del proyecto

Estructura sugerida del workspace:

```text
payment-settlement-pipeline/
  apps/
    payment-api/
    outbox-relay/
    fraud-consumer/
    ledger-consumer/
    notify-consumer/
  libs/
    common/
    contracts/
    database/
    kafka/
    payments-domain/
  docker-compose.yml
  package.json
  tsconfig.base.json
  README.md
  README2.md
  .env
```

---

# 6. Requisitos previos

Antes de ejecutar el proyecto, asegúrate de tener instalado:

- Node.js 20 o superior
- npm
- Docker
- Docker Compose

Puedes verificar con:

```bash
node -v
npm -v
docker -v
docker compose version
```

---

# 7. Instalación del proyecto


```bash
npm install
```

---

# 8. Variables de entorno

Crea un archivo `.env` en la raíz del proyecto con este contenido:

```env
PORT_PAYMENT_API=3000

DB_HOST=localhost
DB_PORT=5433
DB_USER=postgres
DB_PASSWORD=postgres
DB_NAME=payments_db

KAFKA_BROKER=localhost:9092
KAFKA_CLIENT_ID=payment-platform

PAYMENT_CREATED_TOPIC=payment.created.v1
PAYMENT_FAILED_TOPIC=payment.failed.v1

MAX_CONSUMER_RETRIES=3
```

## Nota sobre PostgreSQL
En este proyecto se usa el puerto **5433** para evitar conflicto con instalaciones locales o contenedores previos que ya usen `5432`.

---

# 9. Levantar infraestructura local

## 9.1 docker-compose.yml

Este proyecto usa `docker-compose.yml` para levantar:

- PostgreSQL
- Kafka

## 9.2 Levantar contenedores

```bash
docker-compose up -d
```

o:

```bash
docker compose up -d
```

## 9.3 Ver el estado de los contenedores

```bash
docker-compose ps
```

Debes ver algo similar a:

- `payment-postgres`
- `payment-kafka`

---

# 10. Entrar a los contenedores

## 10.1 Entrar a PostgreSQL

```bash
docker exec -it payment-postgres psql -U postgres -d payments_db
```

### Consultas útiles dentro de PostgreSQL. Puedes usar un IDE para conectarte a la base de datos (ejm. DBeaver)

Ver tablas:

```sql
\dt
```

Salir:

```sql
\q
```

---

## 10.2 Entrar al contenedor de Kafka

```bash
docker exec -it payment-kafka sh
```

Salir:

```bash
exit
```

---

# 11. Crear los topics de Kafka

Lista de topics:

## 11.1 Crear topic principal

```bash
docker exec -it payment-kafka /opt/kafka/bin/kafka-topics.sh \
  --create \
  --topic payment.created.v1 \
  --bootstrap-server localhost:9092 \
  --partitions 3 \
  --replication-factor 1
```

## 11.2 Crear topic de fallos

```bash
docker exec -it payment-kafka /opt/kafka/bin/kafka-topics.sh \
  --create \
  --topic payment.failed.v1 \
  --bootstrap-server localhost:9092 \
  --partitions 3 \
  --replication-factor 1
```

## 11.3 Listar topics

```bash
docker exec -it payment-kafka /opt/kafka/bin/kafka-topics.sh \
  --bootstrap-server localhost:9092 \
  --list
```

Debes ver:

- `payment.created.v1`
- `payment.failed.v1`

---

# 12. Levantar cada proceso de la aplicación

Abre una terminal distinta para cada uno.

## 12.1 Payment API

```bash
npm run start:dev payment-api
```

## 12.2 Outbox Relay

```bash
npm run start:dev outbox-relay
```

## 12.3 Fraud Consumer

```bash
npm run start:dev fraud-consumer
```

## 12.4 Ledger Consumer

```bash
npm run start:dev ledger-consumer
```

## 12.5 Notify Consumer

```bash
npm run start:dev notify-consumer
```

---

# 13. Base de datos del proyecto

Las tablas principales son:

- `payments`
- `outbox_events`
- `payment_processing_steps`
- `processed_events`
- `ledger_entries`
- `dead_letter_events`

## Qué representa cada tabla

### `payments`
Tabla principal del pago.

Campos relevantes:
- `id`
- `country_code`
- `amount_minor`
- `currency`
- `status`

Estados:
- `pending`
- `settled`
- `failed`

---

### `outbox_events`
Eventos pendientes de publicación a Kafka.

Campos relevantes:
- `event_id`
- `aggregate_id`
- `topic`
- `event_type`
- `payload`
- `status`
- `attempts`
- `published_at`

Estados:
- `pending`
- `published`
- `failed`

---

### `payment_processing_steps`
Estado de cada paso del pipeline por pago.

Pasos:
- `fraud`
- `ledger`
- `notify`

Estados:
- `pending`
- `completed`
- `failed`

---

### `processed_events`
Registro de idempotencia de consumers.

Campos:
- `consumer_name`
- `event_id`
- `payment_id`

---

### `ledger_entries`
Representa la escritura contable del pago.

---

### `dead_letter_events`
Persistencia local de eventos que fallaron de forma terminal.

---

# 14. Probar el sistema paso a paso

## 14.1 Crear un pago normal

```bash
curl -X POST http://localhost:3000/payments \
  -H "Content-Type: application/json" \
  -d '{
    "countryCode": "PE",
    "amountMinor": 1500,
    "currency": "PEN"
  }'
```

Respuesta esperada:

```json
{
  "paymentId": "UUID_DEL_PAGO",
  "status": "pending"
}
```

## Importante
Que el `POST` devuelva `pending` es correcto.  
Todavía faltan pasos asíncronos del pipeline.

---

## 14.2 Consultar el pago

```bash
curl http://localhost:3000/payments/<PAYMENT_ID>
```

Ejemplo de respuesta eventual:

```json
{
  "paymentId": "UUID_DEL_PAGO",
  "countryCode": "PE",
  "amountMinor": 1500,
  "currency": "PEN",
  "status": "settled",
  "steps": {
    "fraud": "completed",
    "ledger": "completed",
    "notify": "completed"
  },
  "createdAt": "2026-04-13T00:00:00.000Z",
  "updatedAt": "2026-04-13T00:00:00.000Z"
}
```

---

# 15. Probar casos importantes

## 15.1 Caso exitoso
Usa un monto pequeño:

```bash
curl -X POST http://localhost:3000/payments \
  -H "Content-Type: application/json" \
  -d '{
    "countryCode": "PE",
    "amountMinor": 2500,
    "currency": "PEN"
  }'
```

Resultado esperado:
- `fraud = completed`
- `ledger = completed`
- `notify = completed`
- `payment.status = settled`

---

## 15.2 Caso de fallo de negocio (fraude)
Usa un monto alto:

```bash
curl -X POST http://localhost:3000/payments \
  -H "Content-Type: application/json" \
  -d '{
    "countryCode": "PE",
    "amountMinor": 150001,
    "currency": "PEN"
  }'
```

Resultado esperado:
- `fraud = failed`
- `ledger = completed`
- `payment.status = failed`

---

## 15.3 Caso de fallo técnico con DLT
Usa `countryCode = ZZ` para simular un error técnico en fraude:

```bash
curl -X POST http://localhost:3000/payments \
  -H "Content-Type: application/json" \
  -d '{
    "countryCode": "ZZ",
    "amountMinor": 8000,
    "currency": "USD"
  }'
```

Resultado esperado:
- `fraud = failed`
- `payment.status = failed`
- fila en `dead_letter_events`
- emisión de `payment.failed.v1`

---

# 16. Consultas SQL útiles para ver el pipeline

## 16.1 Ver pagos

```sql
SELECT id, country_code, amount_minor, currency, status, created_at, updated_at
FROM payments
ORDER BY created_at DESC;
```

## 16.2 Ver outbox

```sql
SELECT id, event_id, topic, status, attempts, published_at, created_at
FROM outbox_events
ORDER BY created_at DESC;
```

## 16.3 Ver pasos del pipeline

```sql
SELECT payment_id, step_name, status, last_error, created_at, updated_at
FROM payment_processing_steps
ORDER BY created_at DESC;
```

## 16.4 Ver eventos procesados

```sql
SELECT consumer_name, event_id, payment_id, processed_at
FROM processed_events
ORDER BY processed_at DESC;
```

## 16.5 Ver ledger entries

```sql
SELECT payment_id, amount_minor, currency, created_at
FROM ledger_entries
ORDER BY created_at DESC;
```

## 16.6 Ver dead letter events

```sql
SELECT event_id, consumer_name, topic, error_message, created_at
FROM dead_letter_events
ORDER BY created_at DESC;
```

---

# 17. Consumir mensajes manualmente desde Kafka

## 17.1 Leer topic principal

```bash
docker exec -it payment-kafka /opt/kafka/bin/kafka-console-consumer.sh \
  --bootstrap-server localhost:9092 \
  --topic payment.created.v1 \
  --from-beginning
```

## 17.2 Leer topic de fallos

```bash
docker exec -it payment-kafka /opt/kafka/bin/kafka-console-consumer.sh \
  --bootstrap-server localhost:9092 \
  --topic payment.failed.v1 \
  --from-beginning
```

---

# 18. Reglas de settlement

La lógica de agregación usa estas reglas:

## `failed`
Si:
- `fraud = failed`
o
- `ledger = failed`

## `settled`
Si:
- `fraud = completed`
y
- `ledger = completed`

## `pending`
En cualquier otro caso.

## Nota
`notify` **no bloquea el settlement**.

Eso es deliberado porque notify se modela como un **side effect no crítico**.

---

# 19. Explicación de cada proceso

## 19.1 payment-api
Responsable de:
- recibir `POST /payments`
- recibir `GET /payments/:id`
- crear pago y outbox en una sola transacción

No publica a Kafka directamente.

---

## 19.2 outbox-relay
Responsable de:
- leer `outbox_events` con `status = pending`
- publicar a Kafka
- marcar evento como `published`

No contiene reglas de negocio del pago, podriamos decir que es como un intermediario entre postgres y kafka

---

## 19.3 fraud-consumer
Responsable de:
- consumir `payment.created.v1`
- validar idempotencia
- evaluar fraude
- actualizar `payment_processing_steps`
- mandar a dead letter handling cuando hay fallo técnico terminal

Reglas usadas:
- `amountMinor > 100000` → fraude falla por regla de negocio
- `countryCode = ZZ` → error técnico simulado para DLT

---

## 19.4 ledger-consumer
Responsable de:
- consumir `payment.created.v1`
- validar idempotencia
- insertar en `ledger_entries`
- marcar `ledger = completed`

---

## 19.5 notify-consumer
Responsable de:
- consumir `payment.created.v1`
- validar idempotencia
- marcar `notify = completed`

No bloquea el settlement del pago.

---

# 20. Comportamientos esperados

## Al crear un pago
Siempre responde inicialmente:
- `pending`

## Luego
Dependiendo del pipeline:
- puede pasar a `settled`
- puede pasar a `failed`

---

# 21. Idempotencia

La idempotencia se logra con la tabla `processed_events`.

Cada consumer comprueba si ya procesó:
- `consumer_name`
- `event_id`

Si ya existe, no repite el side effect.

Esto evita:
- dobles actualizaciones
- dobles inserciones de ledger
- doble marcado de pasos

---

# 22. Manejo de errores y DLT

En el caso del `fraud-consumer`, si un evento falla repetidamente por error técnico:

1. se intenta varias veces
2. si sigue fallando:
   - se inserta en `dead_letter_events`
   - el step `fraud` se marca como `failed`
   - el payment se recomputa
   - se publica `payment.failed.v1`

---

# 23. Troubleshooting

## 23.1 PostgreSQL no levanta
Revisa si el puerto está ocupado:

```bash
docker-compose ps
```

Si tienes otro Postgres en `5432`, este proyecto usa `5433`.

---

## 23.2 Kafka no aparece disponible
Revisa logs:

```bash
docker-compose logs kafka
```

---

## 23.3 El relay no publica
Revisa:
- que el `outbox-relay` esté corriendo
- que el evento exista en `outbox_events`
- que el topic exista en Kafka

---

## 23.4 Un consumer no procesa mensajes viejos
Kafka guarda offsets por `groupId`.  
Si quieres reprocesar desde el inicio:
- cambia el `groupId`
- o crea un nuevo payment

---

## 23.5 Un payment sigue en pending
Revisa:
- `payment_processing_steps`
- logs de `fraud-consumer`
- logs de `ledger-consumer`
- logs de `notify-consumer`

---

# 24. Por qué escogi implementar este proyecto

## Exp
Lei los 3 proyectos y todos estan muy interesantes para resolver porque en mis 3 ultimas experiencias (Alfi, Culqi y GG) he trabajado
implementado plataformas como mercadoPago y Stripe. También he participado en la implementacion de sistemas distribuidos en 
distintas entidades financieras en LATAM, que hacen uso de arquitecturas orientada a servicios y eventos. Escogi este ejercicio porque:
- muestra y/o demuestra el flujo de pago simple transaccionalmente hablando,
- por la implementación del patrón outbox, ya que garantiza la operación de pago,
- porque se implementa un handler, en este caso el Dead Letter Topic,
- y porque simula una arquitectura de microservicios y eventos. 


## Decisiones

## Por qué PostgreSQL
Porque facilita:
- transacciones locales
- patrón outbox
- unique constraints para idempotencia
- persistencia clara del estado del pipeline

## Por qué no publicar directo a Kafka
Porque mezclar DB y broker en la misma operación aumenta el riesgo de inconsistencias.

## Por qué no Temporal
Porque para este alcance, Kafka + PostgreSQL + aggregation persistida resuelven el problema central con menor complejidad.

## Por qué notify no bloquea settlement
Porque lo tratamos como efecto lateral no financiero.

---

# 25. Algunas limitaciones

- Los retries técnicos del ejemplo están simplificados.
- No hay tracing ni métricas.
- No hay particionado por país.

---

# 26. Qué haría después con más tiempo

- persistir estado de retries
- dashboards y métricas
- integración con tracing
- particionado por país
- tests de integración más fuertes

---

# 27. Para correr en un ambiente limpio.

## Preparación
- clonar repo
- `npm install`
- crear `.env`

## Infra
- `docker-compose up -d`
- crear topics Kafka

## App
Levantar en terminales separadas:
- `payment-api`
- `outbox-relay`
- `fraud-consumer`
- `ledger-consumer`
- `notify-consumer`

## Pruebas
- crear payment normal
- consultar `GET /payments/:id`
- revisar DB
- revisar topics Kafka
- probar caso fallido de negocio
- probar caso DLT con `ZZ`

---

# 28. Comandos resumen

## Infra
```bash
docker-compose up -d
docker-compose ps
```

## Entrar a PostgreSQL
```bash
docker exec -it payment-postgres psql -U postgres -d payments_db
```

## Ver topics
```bash
docker exec -it payment-kafka /opt/kafka/bin/kafka-topics.sh \
  --bootstrap-server localhost:9092 \
  --list
```

## Ejecutar apps
```bash
npm run start:dev payment-api
npm run start:dev outbox-relay
npm run start:dev fraud-consumer
npm run start:dev ledger-consumer
npm run start:dev notify-consumer
```

## Crear pago
```bash
curl -X POST http://localhost:3000/payments \
  -H "Content-Type: application/json" \
  -d '{
    "countryCode": "PE",
    "amountMinor": 1500,
    "currency": "PEN"
  }'
```

## Consultar pago
```bash
curl http://localhost:3000/payments/<PAYMENT_ID>
```

---

# 29. Estado actual esperado del proyecto

Si todos los procesos están corriendo correctamente:

- un payment normal termina en `settled`
- un payment con fraude de negocio termina en `failed`
- un payment con `countryCode = ZZ` termina en `failed` y genera `dead_letter_events`

---

# 30. Conclusión

Este proyecto demuestra una solución distribuida enfocada en:

- confiabilidad
- consistencia eventual
- separación de responsabilidades
- idempotencia
- observabilidad del pipeline
- manejo explícito de fallos

Gracias!!!