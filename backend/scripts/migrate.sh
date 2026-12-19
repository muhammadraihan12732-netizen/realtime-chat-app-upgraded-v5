#!/bin/sh
# Menjalankan migrasi skema + index pencarian + seed. Aman dijalankan berulang (idempoten).
set -e

if ls prisma/migrations/*/migration.sql >/dev/null 2>&1; then
  echo "▶ prisma migrate deploy"
  npx prisma migrate deploy
else
  echo "⚠ Belum ada folder prisma/migrations — memakai 'db push' (HANYA untuk percobaan awal)."
  echo "  Buat migrasi sungguhan:  npm run migrate:dev -- --name init  lalu commit folder prisma/migrations."
  npx prisma db push
fi

echo "▶ index pencarian (pg_trgm)"
npx prisma db execute --file prisma/sql/search_indexes.sql --schema prisma/schema.prisma

echo "▶ seed"
npx tsx prisma/seed.ts
echo "✔ selesai"
