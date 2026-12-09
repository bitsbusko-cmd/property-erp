// Środowisko testów API: prawdziwy PostgreSQL w procesie (PGlite), te same migracje co w produkcji,
// a zapytania aplikacji wykonywane rolą app_runtime, więc polityki RLS działają jak na produkcji.
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { createApp } from '../../src/server/app';
import type { Db } from '../../src/server/db/client';
import * as schema from '../../src/server/db/schema';
import type { Env } from '../../src/server/env';

export async function setupTestApp() {
  const pg = new PGlite();
  const ownerDb = drizzle(pg, { schema });
  await migrate(ownerDb, { migrationsFolder: './migrations', migrationsTable: '__migrations' });
  await pg.exec('SET ROLE app_runtime');
  const db = ownerDb as unknown as Db;
  const app = createApp({ getDb: () => ({ db }) });
  const env = { APP_ENV: 'test', APP_TZ: 'Europe/Warsaw' } as unknown as Env;
  return { app, env, pg, db, close: () => pg.close() };
}

export type TestApp = Awaited<ReturnType<typeof setupTestApp>>;

/** Klient HTTP z własnym ciasteczkiem sesji (jak przeglądarka jednej osoby). */
export function client(t: TestApp) {
  let cookie = '';
  const call = async (method: string, path: string, body?: unknown) => {
    const headers: Record<string, string> = {};
    if (cookie) headers.cookie = cookie;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const res = await t.app.request(
      path,
      { method, headers, body: body === undefined ? undefined : JSON.stringify(body) },
      t.env,
    );
    const set = res.headers.get('set-cookie');
    if (set) {
      const [pair] = set.split(';');
      cookie = pair?.endsWith('=') ? '' : (pair ?? '');
      if (/Max-Age=0/i.test(set)) cookie = '';
    }
    const text = await res.text();
    // biome-ignore lint/suspicious/noExplicitAny: odpowiedzi w testach sprawdzamy dynamicznie
    const json: any = text ? JSON.parse(text) : null;
    return { status: res.status, json, headers: res.headers };
  };
  return {
    get: (p: string) => call('GET', p),
    post: (p: string, b?: unknown) => call('POST', p, b ?? {}),
    patch: (p: string, b: unknown) => call('PATCH', p, b),
    raw: call,
    get cookie() {
      return cookie;
    },
  };
}

export const PASSWORD = 'bardzo-dlugie-haslo-123';

export async function registerOrg(t: TestApp, orgName: string, email: string) {
  const c = client(t);
  const r = await c.post('/api/auth/register', {
    orgName,
    fullName: `Osoba ${orgName}`,
    email,
    password: PASSWORD,
  });
  if (r.status !== 201) throw new Error(`Rejestracja nie powiodła się: ${JSON.stringify(r.json)}`);
  const me = await c.get('/api/me');
  return { c, me: me.json };
}
