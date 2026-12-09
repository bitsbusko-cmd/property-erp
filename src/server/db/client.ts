// Dostęp do bazy. Każda operacja na danych organizacji przechodzi przez withContext:
// transakcja + SET LOCAL app.org_id / app.user_id, z których korzystają polityki RLS.
import { sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT, PgTransaction } from 'drizzle-orm/pg-core';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

export type Schema = typeof schema;
export type Db = PgDatabase<PgQueryResultHKT, Schema>;
export type Tx = PgTransaction<PgQueryResultHKT, Schema>;

export interface DbContext {
  orgId?: string | null;
  userId?: string | null;
}

export async function withContext<T>(db: Db, ctx: DbContext, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select set_config('app.org_id', ${ctx.orgId ?? ''}, true), set_config('app.user_id', ${ctx.userId ?? ''}, true)`,
    );
    return fn(tx as Tx);
  });
}

/** Połączenie z PostgreSQL przez Hyperdrive (pula połączeń po stronie Cloudflare). */
export function createPostgresDb(connectionString: string): { db: Db; close: () => Promise<void> } {
  const client = postgres(connectionString, { max: 5, fetch_types: false, prepare: true });
  const db = drizzle(client, { schema }) as unknown as Db;
  return { db, close: () => client.end({ timeout: 5 }) };
}
