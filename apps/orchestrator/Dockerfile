FROM wallet-transfer-saga-base AS builder
WORKDIR /app/apps/orchestrator
RUN ../../node_modules/.bin/nest build

FROM node:22-alpine
WORKDIR /app
COPY --from=builder /app/apps/orchestrator/dist/main.js ./main.js
COPY --from=builder /app/node_modules ./node_modules
EXPOSE 3001
CMD ["node", "main.js"]
