# Yape Challenge — Payment Settlement Pipeline

Event-driven payment settlement system built with NestJS, PostgreSQL, Kafka, and the Transactional Outbox pattern.

## Architecture

```
Payment API ──→ Outbox table ──[relay]──→ Kafka ({country}.payments.payment.created.v1)
                                                │
                             ┌──────────────────┼──────────────────┐
                             ▼                  ▼                  ▼
                      FraudConsumer      LedgerConsumer      NotifyConsumer
                      (risk scoring)   (double-entry write)  (push / email)
                         │  │               │  │
                    ok   │  │ retries   ok  │  │ retries
                         │  │ exhausted     │  │ exhausted
                         ▼  ▼               ▼  ▼
          fraud.completed.v1  ──┐  ledger.posted.v1  ──┐
                         │      │            │          │
                         │      ▼            │          ▼
                         │  HandleDLTUseCase │   HandleDLTUseCase
                         │      │            │          │
                         │      └──────┬─────┘──────────┘
                         │             ▼
                         │    payment.failed.v1
                         │
                         └────────┬──────────┘
                                  ▼
                      StatusAggregatorConsumer
                                  │
                                  ▼
                        payment.settled.v1
```

Topics follow per-country namespacing: `{country}.payments.{aggregate}.{event}.{version}`
(e.g., `pe.payments.payment.created.v1`, `mx.payments.ledger.posted.v1`).
Consumers subscribe via regex and process all countries.

### Happy Path

```mermaid
sequenceDiagram
    participant Client
    participant API as Payment API
    participant DB as PostgreSQL
    participant Relay as Outbox Relay
    participant K as Kafka
    participant Fraud as FraudConsumer
    participant Ledger as LedgerConsumer
    participant Agg as StatusAggregator
    participant Notify as NotifyConsumer

    Client->>API: POST /payments {amount, currency, country}
    API->>DB: INSERT payment (pending) + outbox event (atomic)
    API-->>Client: 201 {paymentId, status: "pending"}

    loop Poll every ~1s
        Relay->>DB: SELECT unpublished outbox events
        Relay->>K: Publish to {country}.payments.payment.created.v1
        Relay->>DB: Mark as published
    end

    par Parallel consumers
        K->>Fraud: payment.created.v1
        Fraud->>DB: Save fraud_result + consumer_ack + outbox (atomic)
        Note over Fraud: Risk scoring (low/medium/high)

        K->>Ledger: payment.created.v1
        Ledger->>DB: Save ledger entries + consumer_ack + outbox (atomic)
        Note over Ledger: Double-entry (debit + credit)
    end

    Relay->>K: fraud.completed.v1
    Relay->>K: ledger.posted.v1

    K->>Agg: fraud.completed.v1
    Agg->>DB: Check fraud_results exists? Yes. Ledger exists? No.
    Note over Agg: Waiting for both consumers

    K->>Agg: ledger.posted.v1
    Agg->>DB: Check fraud_results exists? Yes. Ledger exists? Yes.
    Agg->>DB: UPDATE payment → settled + outbox event (atomic)

    Relay->>K: payment.settled.v1
    K->>Notify: payment.settled.v1
    Note over Notify: Send push/email notification

    Client->>API: GET /payments/{id}/status
    API-->>Client: 200 {status: "settled", consistency: "eventual"}
```

### Failure Path (Retry Exhaustion)

```mermaid
sequenceDiagram
    participant K as Kafka
    participant Consumer as FraudConsumer / LedgerConsumer
    participant DLT as HandleDLTUseCase
    participant DB as PostgreSQL
    participant Relay as Outbox Relay

    K->>Consumer: payment.created.v1
    Consumer->>Consumer: Attempt 1 - fails
    Consumer->>Consumer: Wait 1s (backoff)
    Consumer->>Consumer: Attempt 2 - fails
    Consumer->>Consumer: Wait 2s (backoff)
    Consumer->>Consumer: Attempt 3 - fails
    Note over Consumer: MAX_RETRIES exhausted

    Consumer->>DLT: Execute HandleDLTUseCase
    DLT->>DB: UPDATE payment → failed + outbox event (atomic)
    Note over DLT: reason: consumer_exhausted_retries

    Relay->>K: payment.failed.v1
```

## Tech Stack

| Layer     | Technology                        |
|-----------|-----------------------------------|
| Runtime   | Node.js 22                        |
| Framework | NestJS (strict TypeScript)        |
| Database  | PostgreSQL 16                     |
| Messaging | Apache Kafka (Confluent 7.6)      |
| ORM       | TypeORM                           |
| Testing   | Jest                              |
| Containers| Docker Compose                    |

## Prerequisites

- Node.js 22+ (use `nvm use` to activate)
- Docker and Docker Compose

## Quick Start

### 1. Start infrastructure

```bash
docker compose up -d postgres zookeeper kafka kafka-init
```

Wait for all services to be healthy:

```bash
docker compose ps
```

### 2. Install dependencies

```bash
npm install
```

### 3. Run the API and relay

In separate terminals:

```bash
# Terminal 1 — Payment API (HTTP + Kafka consumers)
npm run start:dev

# Terminal 2 — Outbox Relay
npm run start:relay
```

### 4. Run with Docker Compose (all-in-one)

```bash
docker compose up --build
```

The API will be available at `http://localhost:3000`.

## API Endpoints

### Create Payment

```bash
curl -X POST http://localhost:3000/payments \
  -H 'Content-Type: application/json' \
  -d '{"amount": 100.50, "currency": "PEN", "country": "PE"}'
```

**Response 201:**

```json
{
  "paymentId": "a1b2c3d4-...",
  "status": "pending",
  "createdAt": "2026-03-31T12:00:00.000Z"
}
```

### Get Payment Status

```bash
curl http://localhost:3000/payments/{id}/status
```

**Response 200:**

```json
{
  "paymentId": "a1b2c3d4-...",
  "status": "settled",
  "amount": 100.50,
  "currency": "PEN",
  "country": "PE",
  "createdAt": "2026-03-31T12:00:00.000Z",
  "updatedAt": "2026-03-31T12:00:02.000Z"
}
```

### Health Check

```bash
curl http://localhost:3000/health
```

## Testing

```bash
# Unit tests
npm test

```

## Project Structure

```
src/
├── domain/                     # Pure TypeScript — no framework imports
│   ├── entities/               # Payment, OutboxEvent, LedgerEntry
│   ├── value-objects/          # Money, PaymentStatus, CountryCode
│   ├── ports/                  # Repository and publisher interfaces
│   └── errors/                 # Domain-specific errors
├── application/                # Use cases — depends on domain ports only
│   └── use-cases/              # CreatePayment, ProcessFraud, ProcessLedger, etc.
├── infrastructure/             # Adapters — implements domain ports
│   ├── database/               # TypeORM entities, repos, UnitOfWork
│   ├── kafka/                  # Consumers (FraudModule, LedgerModule)
│   ├── outbox/                 # Outbox relay service
│   └── http/                   # Controllers, DTOs, exception filters
├── app.module.ts               # NestJS module wiring
├── main.ts                     # API entrypoint
└── main-relay.ts               # Outbox relay entrypoint
```

## Fraud Rules (Informational)

Fraud scoring is advisory — it does not block settlement. Both consumers succeeding always results in `payment.settled.v1`.

| Condition | Risk Score | Approved |
|-----------|-----------|----------|
| amount > 10,000 | high | no |
| LATAM country + amount > 5,000 | medium | yes |
| otherwise | low | yes |
