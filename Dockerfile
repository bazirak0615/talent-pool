# syntax=docker/dockerfile:1
# Multi-stage Next.js 14 standalone + Prisma (MySQL) for ECS deploy.
# Targets:
#   runner   — 앱 서비스 (default)
#   migrator — DB migration one-shot (ECS RunTask 로 앱 배포 전에 실행)

FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate
RUN npm run build

# ───────────────────────────────────────────────────────
# runner — 앱 서버 (HTTP 서빙)
# ───────────────────────────────────────────────────────
FROM node:22-alpine AS runner
WORKDIR /app
RUN apk add --no-cache openssl

ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV NEXT_TELEMETRY_DISABLED=1

COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/node_modules/@prisma/client ./node_modules/@prisma/client

EXPOSE 3000

# 마이그레이션은 별도 migrator task 가 처리. 앱은 바로 서버만 기동.
CMD ["node", "server.js"]

# ───────────────────────────────────────────────────────
# migrator — DB migration one-shot (ECS RunTask 로 실행)
# deploy.yml 의 "Run DB migration" step 이 이 이미지로 task 실행 후
# exit code 0 확인되면 앱 서비스를 force-deploy.
# ───────────────────────────────────────────────────────
FROM node:22-alpine AS migrator
WORKDIR /app
RUN apk add --no-cache openssl

COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/node_modules/prisma ./node_modules/prisma
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma

# prisma db push 는 schema drift 없을 때 no-op, 있으면 DDL 적용.
# destructive 변경(컬럼 제거 등)은 기본 거부 — 의도된 경우만 --accept-data-loss 추가 필요.
CMD ["node", "./node_modules/prisma/build/index.js", "db", "push", "--skip-generate"]
