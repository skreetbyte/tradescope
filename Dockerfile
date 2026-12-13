# TradeScope API — free cloud deployment (Render + Neon)
FROM node:24-alpine AS deps
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

FROM node:24-alpine AS builder
WORKDIR /app
RUN corepack enable
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN pnpm build:packages && pnpm --filter @tradescope/api build

FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/infra ./infra
COPY --from=builder /app/package.json ./
EXPOSE 8080
CMD ["sh", "-c", "node dist/scripts/migrate.js && node dist/main.js"]
