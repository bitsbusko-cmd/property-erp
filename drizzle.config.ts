import { defineConfig } from 'drizzle-kit';

// Migracje uruchamiamy bezpośrednim połączeniem z bazą (rola właściciela schematu), nie przez Hyperdrive.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/server/db/schema.ts',
  out: './migrations',
  dbCredentials: { url: process.env.DATABASE_URL ?? '' },
  migrations: { table: '__migrations', schema: 'public' },
});
