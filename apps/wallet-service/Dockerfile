FROM wallet-transfer-saga-base AS builder
WORKDIR /app/apps/wallet-service
RUN ../../node_modules/.bin/nest build

FROM node:22-alpine
WORKDIR /app
COPY --from=builder /app/apps/wallet-service/dist/main.js ./main.js
COPY --from=builder /app/node_modules ./node_modules
CMD ["node", "main.js"]
