// Rejestracja organizacji (samoobsługowy start), logowanie z blokadą po nieudanych próbach, 2FA, wylogowanie.
import { zValidator } from '@hono/zod-validator';
import { and, eq, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { getCookie } from 'hono/cookie';
import { z } from 'zod';
import { withContext } from '../../db/client';
import { memberships, organizations, sessions, users } from '../../db/schema';
import {
  DUMMY_PASSWORD_HASH,
  hashPassword,
  newTotpSecret,
  otpauthUrl,
  sha256Hex,
  verifyPassword,
  verifyTotp,
} from '../../lib/crypto';
import { badRequest, conflict, HttpError, unauthorized } from '../../lib/errors';
import { clientIp, requireUser } from '../../lib/http';
import type { AppEnv } from '../../types';
import { audit } from '../audit/service';
import { COOKIE, clearSessionCookie, createSession } from './session';

export const MAX_FAILED_LOGINS = 8;
export const LOCK_MINUTES = 15;

const email = z.string().trim().toLowerCase().email('Podaj poprawny adres e-mail.').max(254);
const password = z.string().min(12, 'Hasło musi mieć co najmniej 12 znaków.').max(200);
const code = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'Kod ma 6 cyfr.');

const registerSchema = z.object({
  orgName: z.string().trim().min(2, 'Podaj nazwę firmy.').max(120),
  fullName: z.string().trim().min(2, 'Podaj imię i nazwisko.').max(120),
  email,
  password,
  modeRental: z.boolean().default(true),
  modeCommunity: z.boolean().default(false),
});

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ł/g, 'l')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'org';

/** Pierwsza aktywna organizacja osoby (do ustawienia w nowej sesji). */
async function firstOrgId(db: AppEnv['Variables']['db'], userId: string): Promise<string | null> {
  const [m] = await withContext(db, { userId }, (tx) =>
    tx
      .select({ orgId: memberships.orgId })
      .from(memberships)
      .where(and(eq(memberships.userId, userId), eq(memberships.status, 'active')))
      .orderBy(memberships.createdAt)
      .limit(1),
  );
  return m?.orgId ?? null;
}

export const authRoutes = new Hono<AppEnv>()
  .post('/register', zValidator('json', registerSchema), async (c) => {
    const body = c.req.valid('json');
    const db = c.get('db');
    const passwordHash = await hashPassword(body.password);
    const orgId = crypto.randomUUID();
    const userId = crypto.randomUUID();
    const slug = `${slugify(body.orgName)}-${orgId.slice(0, 6)}`;

    try {
      await withContext(db, { orgId, userId }, async (tx) => {
        const [existing] = await tx
          .select({ id: users.id })
          .from(users)
          .where(sql`lower(${users.email}) = ${body.email}`);
        if (existing) throw conflict('email_taken', 'Konto z tym adresem już istnieje. Zaloguj się.');
        await tx.insert(organizations).values({
          id: orgId,
          name: body.orgName,
          slug,
          modeRental: body.modeRental,
          modeCommunity: body.modeCommunity,
        });
        await tx
          .insert(users)
          .values({ id: userId, email: body.email, fullName: body.fullName, passwordHash });
        await tx.insert(memberships).values({ orgId, userId, role: 'owner' });
        await audit(tx, {
          orgId,
          userId,
          action: 'org.created',
          entityType: 'organization',
          entityId: orgId,
          data: { name: body.orgName },
          ip: clientIp(c),
        });
        await createSession(c, tx, { userId, orgId, mfaPassed: true });
      });
    } catch (e) {
      // Równoległa rejestracja tego samego adresu: unikalny indeks zwraca 23505.
      if (!(e instanceof HttpError) && String((e as { code?: string })?.code) === '23505') {
        throw conflict('email_taken', 'Konto z tym adresem już istnieje. Zaloguj się.');
      }
      throw e;
    }
    return c.json({ ok: true }, 201);
  })

  .post('/login', zValidator('json', z.object({ email, password: z.string().max(200) })), async (c) => {
    const { email: mail, password: pass } = c.req.valid('json');
    const db = c.get('db');
    const [user] = await db.select().from(users).where(sql`lower(${users.email}) = ${mail}`).limit(1);

    const invalid = () => unauthorized('Nieprawidłowy e-mail lub hasło.');
    if (!user) {
      await verifyPassword(pass, DUMMY_PASSWORD_HASH);
      await withContext(db, {}, (tx) =>
        audit(tx, {
          orgId: null,
          userId: null,
          action: 'auth.login_failed',
          data: { email: mail },
          ip: clientIp(c),
        }),
      );
      throw invalid();
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new HttpError(
        423,
        'locked',
        `Konto jest czasowo zablokowane po ${MAX_FAILED_LOGINS} nieudanych próbach. Spróbuj za kilka minut.`,
      );
    }
    const ok = await verifyPassword(pass, user.passwordHash);
    if (!ok) {
      const failed = user.failedLogins + 1;
      const lock = failed >= MAX_FAILED_LOGINS;
      await withContext(db, { userId: user.id }, async (tx) => {
        await tx
          .update(users)
          .set({
            failedLogins: lock ? 0 : failed,
            lockedUntil: lock ? new Date(Date.now() + LOCK_MINUTES * 60_000) : user.lockedUntil,
          })
          .where(eq(users.id, user.id));
        await audit(tx, {
          orgId: null,
          userId: user.id,
          action: lock ? 'auth.locked' : 'auth.login_failed',
          ip: clientIp(c),
        });
      });
      throw invalid();
    }

    const orgId = await firstOrgId(db, user.id);
    await withContext(db, { orgId, userId: user.id }, async (tx) => {
      await tx
        .update(users)
        .set({ failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() })
        .where(eq(users.id, user.id));
      await createSession(c, tx, { userId: user.id, orgId, mfaPassed: !user.totpEnabled });
      await audit(tx, { orgId, userId: user.id, action: 'auth.login', ip: clientIp(c) });
    });
    return c.json({ ok: true, mfaRequired: user.totpEnabled });
  })

  .post('/mfa', zValidator('json', z.object({ code })), async (c) => {
    const s = c.get('session');
    if (!s) throw unauthorized();
    const db = c.get('db');
    const [user] = await db.select().from(users).where(eq(users.id, s.userId));
    if (!user?.totpEnabled || !user.totpSecret)
      throw badRequest('mfa_not_enabled', 'Weryfikacja dwuetapowa nie jest włączona.');
    const step = await verifyTotp(user.totpSecret, c.req.valid('json').code);
    if (step === null || (user.totpLastStep !== null && step <= user.totpLastStep)) {
      throw unauthorized('Nieprawidłowy kod. Sprawdź czas w telefonie i spróbuj ponownie.');
    }
    await withContext(db, { orgId: s.orgId, userId: s.userId }, async (tx) => {
      await tx.update(users).set({ totpLastStep: step }).where(eq(users.id, user.id));
      await tx.update(sessions).set({ mfaPassed: true }).where(eq(sessions.tokenHash, s.tokenHash));
      await audit(tx, { orgId: s.orgId, userId: s.userId, action: 'auth.mfa_passed', ip: clientIp(c) });
    });
    return c.json({ ok: true });
  })

  .post('/logout', async (c) => {
    const token = getCookie(c, COOKIE);
    const s = c.get('session');
    if (token) {
      const hash = await sha256Hex(token);
      await withContext(c.get('db'), { orgId: s?.orgId, userId: s?.userId }, async (tx) => {
        await tx.delete(sessions).where(eq(sessions.tokenHash, hash));
        if (s) await audit(tx, { orgId: s.orgId, userId: s.userId, action: 'auth.logout', ip: clientIp(c) });
      });
    }
    clearSessionCookie(c);
    return c.json({ ok: true });
  });

/** Konto zalogowanej osoby: włączanie i wyłączanie 2FA. */
export const accountRoutes = new Hono<AppEnv>()
  .post('/totp/setup', async (c) => {
    const s = requireUser(c);
    if (s.totpEnabled) throw badRequest('mfa_already_enabled', 'Weryfikacja dwuetapowa jest już włączona.');
    const secret = newTotpSecret();
    await withContext(c.get('db'), { userId: s.userId }, (tx) =>
      tx.update(users).set({ totpSecret: secret }).where(eq(users.id, s.userId)),
    );
    return c.json({ secret, otpauthUrl: otpauthUrl(secret, s.email) });
  })

  .post('/totp/enable', zValidator('json', z.object({ code })), async (c) => {
    const s = requireUser(c);
    const db = c.get('db');
    const [user] = await db.select().from(users).where(eq(users.id, s.userId));
    if (!user?.totpSecret) throw badRequest('mfa_no_secret', 'Najpierw rozpocznij konfigurację.');
    const step = await verifyTotp(user.totpSecret, c.req.valid('json').code);
    if (step === null) throw badRequest('mfa_bad_code', 'Nieprawidłowy kod.');
    await withContext(db, { orgId: s.orgId, userId: s.userId }, async (tx) => {
      await tx.update(users).set({ totpEnabled: true, totpLastStep: step }).where(eq(users.id, s.userId));
      await tx.update(sessions).set({ mfaPassed: true }).where(eq(sessions.tokenHash, s.tokenHash));
      await audit(tx, { orgId: s.orgId, userId: s.userId, action: 'auth.mfa_enabled', ip: clientIp(c) });
    });
    return c.json({ ok: true });
  })

  .post('/totp/disable', zValidator('json', z.object({ code })), async (c) => {
    const s = requireUser(c);
    const db = c.get('db');
    const [user] = await db.select().from(users).where(eq(users.id, s.userId));
    if (!user?.totpEnabled || !user.totpSecret)
      throw badRequest('mfa_not_enabled', 'Weryfikacja dwuetapowa nie jest włączona.');
    const step = await verifyTotp(user.totpSecret, c.req.valid('json').code);
    if (step === null || (user.totpLastStep !== null && step <= user.totpLastStep)) {
      throw badRequest('mfa_bad_code', 'Nieprawidłowy kod.');
    }
    await withContext(db, { orgId: s.orgId, userId: s.userId }, async (tx) => {
      await tx
        .update(users)
        .set({ totpEnabled: false, totpSecret: null, totpLastStep: null })
        .where(eq(users.id, s.userId));
      await audit(tx, { orgId: s.orgId, userId: s.userId, action: 'auth.mfa_disabled', ip: clientIp(c) });
    });
    return c.json({ ok: true });
  });
