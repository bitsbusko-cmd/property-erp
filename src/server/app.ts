// Składanie aplikacji HTTP: middleware bezpieczeństwa, baza na żądanie, sesja, moduły API.
import { Hono } from 'hono';
import { csrf } from 'hono/csrf';
import { HTTPException } from 'hono/http-exception';
import { secureHeaders } from 'hono/secure-headers';
import { ZodError } from 'zod';
import { HttpError } from './lib/errors';
import { auditRoutes } from './modules/audit/routes';
import { accountRoutes, authRoutes } from './modules/auth/routes';
import { sessionMiddleware } from './modules/auth/session';
import { meRoutes, orgRoutes } from './modules/tenancy/routes';
import type { AppDeps, AppEnv } from './types';

export function createApp(deps: AppDeps) {
  const app = new Hono<AppEnv>();

  app.use(
    '*',
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", 'data:'],
        styleSrc: ["'self'", "'unsafe-inline'"],
        frameAncestors: ["'none'"],
      },
      referrerPolicy: 'strict-origin-when-cross-origin',
    }),
  );

  const api = new Hono<AppEnv>();
  // Żądania zmieniające dane muszą mieć JSON (wymusza preflight CORS) i zgodny Origin.
  api.use('*', csrf());
  api.use('*', async (c, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
      const ct = c.req.header('content-type') ?? '';
      if (c.req.header('content-length') !== '0' && ct && !ct.startsWith('application/json')) {
        throw new HttpError(415, 'unsupported_media_type', 'Oczekiwano application/json.');
      }
    }
    const { db, close } = deps.getDb(c.env);
    c.set('db', db);
    try {
      await next();
    } finally {
      if (close) {
        try {
          c.executionCtx.waitUntil(close());
        } catch {
          await close();
        }
      }
    }
  });
  api.use('*', sessionMiddleware);
  api.get('/health', (c) => c.json({ ok: true, env: c.env.APP_ENV }));
  api.route('/auth', authRoutes);
  api.route('/me', meRoutes);
  api.route('/me', accountRoutes);
  api.route('/org', orgRoutes);
  api.route('/audit', auditRoutes);
  api.notFound((c) => c.json({ error: { code: 'not_found', message: 'Nie ma takiego zasobu API.' } }, 404));

  app.route('/api', api);

  app.onError((err, c) => {
    if (err instanceof HttpError) {
      return c.json({ error: { code: err.code, message: err.message } }, err.status);
    }
    if (err instanceof HTTPException) {
      return c.json({ error: { code: 'http', message: err.message || 'Żądanie odrzucone.' } }, err.status);
    }
    if (err instanceof ZodError) {
      return c.json(
        { error: { code: 'validation', message: err.issues[0]?.message ?? 'Błędne dane.' } },
        400,
      );
    }
    console.error('Nieobsłużony błąd', err);
    return c.json({ error: { code: 'internal', message: 'Wystąpił błąd serwera. Spróbuj ponownie.' } }, 500);
  });

  return app;
}
