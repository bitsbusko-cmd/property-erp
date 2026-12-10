// Sesje: losowy token w ciasteczku HttpOnly, w bazie skrót SHA-256. Ważność 12 h od zalogowania.
import { isRole, permsOf } from '@shared/rbac';
import { and, eq, gt, lt } from 'drizzle-orm';
import type { Context, MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { type Db, type Tx, withContext } from '../../db/client';
import { memberships, sessions, users } from '../../db/schema';
import { randomToken, sha256Hex } from '../../lib/crypto';
import type { AppEnv, SessionInfo } from '../../types';

export const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
export const COOKIE = 'pm_session';

const secureCookies = (c: Context<AppEnv>) => c.env.APP_ENV !== 'development' && c.env.APP_ENV !== 'test';

export async function createSession(
  c: Context<AppEnv>,
  tx: Tx,
  input: { userId: string; orgId: string | null; mfaPassed: boolean },
): Promise<void> {
  const token = randomToken();
  await tx.insert(sessions).values({
    tokenHash: await sha256Hex(token),
    userId: input.userId,
    orgId: input.orgId,
    mfaPassed: input.mfaPassed,
    expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    ip: c.req.header('cf-connecting-ip') ?? null,
    userAgent: c.req.header('user-agent')?.slice(0, 300) ?? null,
  });
  setCookie(c, COOKIE, token, {
    httpOnly: true,
    secure: secureCookies(c),
    sameSite: 'Lax',
    path: '/',
    maxAge: SESSION_TTL_MS / 1000,
  });
}

export function clearSessionCookie(c: Context<AppEnv>) {
  deleteCookie(c, COOKIE, { path: '/', secure: secureCookies(c) });
}

export async function loadSession(db: Db, token: string): Promise<SessionInfo | null> {
  const tokenHash = await sha256Hex(token);
  const [row] = await db
    .select({
      tokenHash: sessions.tokenHash,
      userId: sessions.userId,
      orgId: sessions.orgId,
      mfaPassed: sessions.mfaPassed,
      email: users.email,
      fullName: users.fullName,
      totpEnabled: users.totpEnabled,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, new Date())))
    .limit(1);
  if (!row) return null;

  let role: SessionInfo['role'] = null;
  if (row.orgId) {
    const orgId = row.orgId;
    const [m] = await withContext(db, { orgId, userId: row.userId }, (tx) =>
      tx
        .select({ role: memberships.role })
        .from(memberships)
        .where(
          and(
            eq(memberships.orgId, orgId),
            eq(memberships.userId, row.userId),
            eq(memberships.status, 'active'),
          ),
        ),
    );
    role = m && isRole(m.role) ? m.role : null;
  }
  return {
    ...row,
    orgId: role ? row.orgId : null,
    role,
    permissions: new Set(role ? permsOf(role) : []),
  };
}

export const sessionMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = getCookie(c, COOKIE);
  c.set('session', token ? await loadSession(c.get('db'), token) : null);
  await next();
};

export async function deleteExpiredSessions(db: Db): Promise<void> {
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
}
