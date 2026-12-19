# syntax=docker/dockerfile:1.7
FROM node:22-alpine AS base
WORKDIR /app
RUN apk add --no-cache openssl tini

# ── semua dependensi (dev + prod) ──
FROM base AS deps
COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi

# ── build TypeScript → dist ──
FROM deps AS build
COPY tsconfig.json tsconfig.build.json ./
COPY prisma ./prisma
COPY src ./src
RUN npx prisma generate && npm run build

# ── tools: migrasi + seed (dijalankan sekali oleh service `migrate`) ──
FROM build AS tools
COPY scripts ./scripts
RUN chmod +x scripts/*.sh
USER node
CMD ["sh", "scripts/migrate.sh"]

# ── dependensi production saja ──
FROM base AS prod-deps
COPY package.json package-lock.json* ./
COPY prisma ./prisma
RUN if [ -f package-lock.json ]; then npm ci --omit=dev; else npm install --omit=dev; fi \
 && npx prisma generate

# ── runtime ramping ──
FROM base AS runtime
ENV NODE_ENV=production
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
USER node
EXPOSE 4000
ENTRYPOINT ["/sbin/tini", "--"]
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=5 \
  CMD wget -qO- http://127.0.0.1:4000/health || exit 1
CMD ["node", "dist/server.js"]
