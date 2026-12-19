-- Prisma belum bisa mendeklarasikan index trigram. Jalankan SEKALI setelah migrasi pertama
-- (atau salin ke file migrasi kustom: `prisma migrate dev --create-only`).
-- Mempercepat pencarian pesan (ILIKE '%kata%') dan pencarian user.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS message_content_trgm_idx
  ON "Message" USING gin ("content" gin_trgm_ops)
  WHERE "deletedAt" IS NULL;

CREATE INDEX IF NOT EXISTS user_username_trgm_idx
  ON "User" USING gin ("username" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS profile_displayname_trgm_idx
  ON "Profile" USING gin ("displayName" gin_trgm_ops);
