import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // Env dummy supaya config/env.ts lolos validasi pada unit test (tanpa koneksi apa pun).
    // Nilai asli dari shell/.env dipakai bila ada (tes integrasi).
    env: {
      NODE_ENV: "test",
      DATABASE_URL: process.env.DATABASE_URL ?? "postgresql://u:p@localhost:5432/test",
      JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET ?? "test-secret-test-secret-test-secret-123456",
    },
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
