// Punkt wejścia Workera: API (fetch) i zadania cykliczne (scheduled). Interfejs serwują zasoby statyczne.
import { createApp } from './app';
import { createPostgresDb } from './db/client';
import type { Env } from './env';
import { deleteExpiredSessions } from './modules/auth/session';

const app = createApp({ getDb: (env) => createPostgresDb(env.HYPERDRIVE.connectionString) });

export default {
  fetch: app.fetch,
  async scheduled(_event, env, ctx) {
    const { db, close } = createPostgresDb(env.HYPERDRIVE.connectionString);
    ctx.waitUntil(
      deleteExpiredSessions(db)
        .catch((e) => console.error('Zadanie cykliczne nie powiodło się:', e))
        .finally(close),
    );
  },
} satisfies ExportedHandler<Env>;
