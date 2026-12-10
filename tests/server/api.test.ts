import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '../../src/server/db/client';
import { auditLog, memberships, organizations, users } from '../../src/server/db/schema';
import { totpCode, totpStep } from '../../src/server/lib/crypto';
import { MAX_FAILED_LOGINS } from '../../src/server/modules/auth/routes';
import { client, PASSWORD, registerOrg, setupTestApp, type TestApp } from './harness';

let t: TestApp;
beforeAll(async () => {
  t = await setupTestApp();
});
afterAll(async () => {
  await t.close();
});

describe('rejestracja i logowanie', () => {
  it('rejestracja zakłada organizację, właściciela i sesję', async () => {
    const { me } = await registerOrg(t, 'Zarządca Alfa', 'alfa@example.pl');
    expect(me.org.name).toBe('Zarządca Alfa');
    expect(me.org.modeRental).toBe(true);
    expect(me.role).toBe('owner');
    expect(me.permissions).toContain('members.manage');
    expect(me.organizations).toHaveLength(1);
  });

  it('nie pozwala zarejestrować drugi raz tego samego adresu (bez względu na wielkość liter)', async () => {
    const c = client(t);
    const r = await c.post('/api/auth/register', {
      orgName: 'Duplikat',
      fullName: 'Ktoś',
      email: 'ALFA@example.pl',
      password: PASSWORD,
    });
    expect(r.status).toBe(409);
    expect(r.json.error.code).toBe('email_taken');
  });

  it('waliduje dane wejściowe', async () => {
    const r = await client(t).post('/api/auth/register', {
      orgName: 'X',
      fullName: 'Y',
      email: 'zly',
      password: 'krotkie',
    });
    expect(r.status).toBe(400);
  });

  it('loguje, wylogowuje i odrzuca błędne hasło', async () => {
    const c = client(t);
    expect(
      (await c.post('/api/auth/login', { email: 'alfa@example.pl', password: 'zle-haslo-000' })).status,
    ).toBe(401);
    const ok = await c.post('/api/auth/login', { email: 'Alfa@Example.pl', password: PASSWORD });
    expect(ok.status).toBe(200);
    expect(ok.json.mfaRequired).toBe(false);
    expect((await c.get('/api/me')).status).toBe(200);
    await c.post('/api/auth/logout');
    expect((await c.get('/api/me')).status).toBe(401);
  });

  it(`blokuje konto po ${MAX_FAILED_LOGINS} nieudanych próbach`, async () => {
    await registerOrg(t, 'Blokada', 'blokada@example.pl');
    const c = client(t);
    for (let i = 0; i < MAX_FAILED_LOGINS; i++) {
      await c.post('/api/auth/login', { email: 'blokada@example.pl', password: 'zle-haslo-000' });
    }
    const r = await c.post('/api/auth/login', { email: 'blokada@example.pl', password: PASSWORD });
    expect(r.status).toBe(423);
  });

  it('odrzuca żądania zmieniające dane bez JSON', async () => {
    const r = await t.app.request(
      '/api/auth/login',
      {
        method: 'POST',
        headers: { 'content-type': 'text/plain', origin: 'https://evil.example' },
        body: 'x',
      },
      t.env,
    );
    expect([403, 415]).toContain(r.status);
  });
});

describe('weryfikacja dwuetapowa', () => {
  it('włącza 2FA, wymaga kodu przy logowaniu i nie przyjmuje kodu drugi raz', async () => {
    const { c } = await registerOrg(t, 'Bezpieczna', 'mfa@example.pl');
    const setup = await c.post('/api/me/totp/setup');
    expect(setup.status).toBe(200);
    const secret: string = setup.json.secret;
    const step = totpStep();
    expect((await c.post('/api/me/totp/enable', { code: await totpCode(secret, step) })).status).toBe(200);

    const d = client(t);
    const login = await d.post('/api/auth/login', { email: 'mfa@example.pl', password: PASSWORD });
    expect(login.json.mfaRequired).toBe(true);
    // Bez kodu sesja nie daje dostępu.
    expect((await d.get('/api/me')).status).toBe(401);
    // Ten sam kod co przy włączaniu jest już zużyty.
    expect((await d.post('/api/auth/mfa', { code: await totpCode(secret, step) })).status).toBe(401);
    expect((await d.post('/api/auth/mfa', { code: await totpCode(secret, step + 1) })).status).toBe(200);
    expect((await d.get('/api/me')).json.user.totpEnabled).toBe(true);
  });
});

describe('izolacja organizacji (RLS)', () => {
  it('osoba z jednej organizacji nie widzi członków ani dziennika drugiej', async () => {
    const a = await registerOrg(t, 'Najem Beta', 'beta@example.pl');
    const b = await registerOrg(t, 'Najem Gamma', 'gamma@example.pl');

    const membersA = await a.c.get('/api/org/members');
    expect(membersA.json.members.map((m: { email: string }) => m.email)).toEqual(['beta@example.pl']);

    const auditB = await b.c.get('/api/audit');
    const entityIdsB = auditB.json.entries.map((e: { entityId: string | null }) => e.entityId);
    expect(entityIdsB).not.toContain(a.me.org.id);

    // Przełączenie na cudzą organizację jest odrzucone.
    expect((await a.c.post('/api/me/org', { orgId: b.me.org.id })).status).toBe(403);
  });

  it('baza sama odcina dane innych organizacji, nawet przy zapytaniu bez filtra', async () => {
    const a = await registerOrg(t, 'Delta', 'delta@example.pl');
    const visible = await withContext(t.db, { orgId: a.me.org.id, userId: a.me.user.id }, (tx) =>
      tx.select({ orgId: memberships.orgId }).from(memberships),
    );
    expect(new Set(visible.map((v) => v.orgId))).toEqual(new Set([a.me.org.id]));

    const orgs = await withContext(t.db, { orgId: a.me.org.id, userId: a.me.user.id }, (tx) =>
      tx.select({ id: organizations.id }).from(organizations),
    );
    expect(orgs.map((o) => o.id)).toEqual([a.me.org.id]);

    const noCtx = await withContext(t.db, {}, (tx) => tx.select().from(auditLog));
    expect(noCtx).toHaveLength(0);
  });

  it('dziennik zdarzeń jest tylko do dopisywania', async () => {
    const a = await registerOrg(t, 'Epsilon', 'epsilon@example.pl');
    await expect(
      withContext(t.db, { orgId: a.me.org.id, userId: a.me.user.id }, (tx) =>
        tx.delete(auditLog).where(eq(auditLog.orgId, a.me.org.id)),
      ),
    ).rejects.toThrow();
  });
});

describe('zespół i role', () => {
  it('zmienia rolę, pilnuje ostatniego właściciela i zapisuje zdarzenie', async () => {
    const { c, me } = await registerOrg(t, 'Zeta', 'zeta@example.pl');
    // Druga osoba w tej samej organizacji (zaproszenia e-mail dojdą w kolejnym etapie).
    const other = await registerOrg(t, 'Zeta Prywatna', 'ksiegowa@example.pl');
    await withContext(t.db, { orgId: me.org.id, userId: me.user.id }, (tx) =>
      tx.insert(memberships).values({ orgId: me.org.id, userId: other.me.user.id, role: 'accountant' }),
    );

    expect((await c.patch(`/api/org/members/${me.user.id}`, { role: 'accountant' })).json.error.code).toBe(
      'last_owner',
    );
    expect((await c.patch(`/api/org/members/${other.me.user.id}`, { role: 'property_manager' })).status).toBe(
      200,
    );
    expect((await c.patch(`/api/org/members/${other.me.user.id}`, { role: 'krol' })).status).toBe(400);

    // Księgowa przełącza się na Zetę i nie może zarządzać zespołem ani czytać dziennika.
    expect((await other.c.post('/api/me/org', { orgId: me.org.id })).status).toBe(200);
    const meOther = await other.c.get('/api/me');
    expect(meOther.json.role).toBe('property_manager');
    expect((await other.c.patch(`/api/org/members/${me.user.id}`, { role: 'tenant' })).status).toBe(403);
    expect((await other.c.get('/api/audit')).status).toBe(403);

    const log = await c.get('/api/audit');
    expect(log.json.entries.some((e: { action: string }) => e.action === 'member.role_changed')).toBe(true);
  });

  it('wymaga logowania do API organizacji', async () => {
    expect((await client(t).get('/api/org/members')).status).toBe(401);
  });
});

describe('użytkownicy', () => {
  it('przechowuje tylko skrót hasła', async () => {
    const [u] = await t.db.select().from(users).where(eq(users.email, 'alfa@example.pl'));
    expect(u?.passwordHash).not.toContain(PASSWORD);
  });
});
