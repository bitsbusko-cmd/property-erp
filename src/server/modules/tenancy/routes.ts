// Organizacja i zespół: kim jestem, przełączanie organizacji, lista członków, zmiana ról.
import { zValidator } from '@hono/zod-validator';
import type { Me, Member } from '@shared/api-types';
import { isRole, ROLES, type Role } from '@shared/rbac';
import { and, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { withContext } from '../../db/client';
import { memberships, organizations, sessions, users } from '../../db/schema';
import { badRequest, forbidden, notFound } from '../../lib/errors';
import { clientIp, requirePerm, requireUser } from '../../lib/http';
import type { AppEnv } from '../../types';
import { audit } from '../audit/service';

export const meRoutes = new Hono<AppEnv>()
  .get('/', async (c) => {
    const s = requireUser(c);
    const result = await withContext(c.get('db'), { orgId: s.orgId, userId: s.userId }, async (tx) => {
      const orgs = await tx
        .select({ id: organizations.id, name: organizations.name, role: memberships.role })
        .from(memberships)
        .innerJoin(organizations, eq(organizations.id, memberships.orgId))
        .where(and(eq(memberships.userId, s.userId), eq(memberships.status, 'active')))
        .orderBy(organizations.name);
      const [org] = s.orgId
        ? await tx
            .select({
              id: organizations.id,
              name: organizations.name,
              modeRental: organizations.modeRental,
              modeCommunity: organizations.modeCommunity,
            })
            .from(organizations)
            .where(eq(organizations.id, s.orgId))
        : [];
      return { orgs, org: org ?? null };
    });
    const body: Me = {
      user: { id: s.userId, email: s.email, fullName: s.fullName, totpEnabled: s.totpEnabled },
      org: result.org,
      role: s.role,
      permissions: [...s.permissions],
      organizations: result.orgs.filter((o) => isRole(o.role)).map((o) => ({ ...o, role: o.role as Role })),
    };
    return c.json(body);
  })

  .post('/org', zValidator('json', z.object({ orgId: z.string().uuid() })), async (c) => {
    const s = requireUser(c);
    const { orgId } = c.req.valid('json');
    await withContext(c.get('db'), { orgId, userId: s.userId }, async (tx) => {
      const [m] = await tx
        .select({ role: memberships.role })
        .from(memberships)
        .where(
          and(
            eq(memberships.orgId, orgId),
            eq(memberships.userId, s.userId),
            eq(memberships.status, 'active'),
          ),
        );
      if (!m) throw forbidden('Nie należysz do tej organizacji.');
      await tx.update(sessions).set({ orgId }).where(eq(sessions.tokenHash, s.tokenHash));
      await audit(tx, { orgId, userId: s.userId, action: 'org.switched', ip: clientIp(c) });
    });
    return c.json({ ok: true });
  });

export const orgRoutes = new Hono<AppEnv>()
  .get('/members', async (c) => {
    const s = requirePerm(c, 'members.read');
    const rows = await withContext(c.get('db'), { orgId: s.orgId, userId: s.userId }, (tx) =>
      tx
        .select({
          userId: memberships.userId,
          email: users.email,
          fullName: users.fullName,
          role: memberships.role,
          status: memberships.status,
          createdAt: memberships.createdAt,
        })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(eq(memberships.orgId, s.orgId))
        .orderBy(users.fullName),
    );
    const members: Member[] = rows.map((r) => ({
      ...r,
      role: r.role as Role,
      createdAt: r.createdAt.toISOString(),
    }));
    return c.json({ members });
  })

  .patch(
    '/members/:userId',
    zValidator('json', z.object({ role: z.string().refine(isRole, 'Nieznana rola.') })),
    async (c) => {
      const s = requirePerm(c, 'members.manage');
      const userId = c.req.param('userId');
      const role = c.req.valid('json').role as Role;
      if (role === 'owner' && s.role !== 'owner')
        throw forbidden('Rolę właściciela może nadać tylko właściciel.');

      await withContext(c.get('db'), { orgId: s.orgId, userId: s.userId }, async (tx) => {
        const all = await tx
          .select({ userId: memberships.userId, role: memberships.role })
          .from(memberships)
          .where(and(eq(memberships.orgId, s.orgId), eq(memberships.status, 'active')));
        const target = all.find((m) => m.userId === userId);
        if (!target) throw notFound('Ta osoba nie należy do organizacji.');
        if (target.role === 'owner' && s.role !== 'owner')
          throw forbidden('Rolę właściciela może zmienić tylko właściciel.');
        const owners = all.filter((m) => m.role === 'owner').length;
        if (target.role === 'owner' && role !== 'owner' && owners <= 1) {
          throw badRequest('last_owner', 'Organizacja musi mieć co najmniej jednego właściciela.');
        }
        await tx
          .update(memberships)
          .set({ role })
          .where(and(eq(memberships.orgId, s.orgId), eq(memberships.userId, userId)));
        await audit(tx, {
          orgId: s.orgId,
          userId: s.userId,
          action: 'member.role_changed',
          entityType: 'user',
          entityId: userId,
          data: { from: target.role, to: role },
          ip: clientIp(c),
        });
      });
      return c.json({ ok: true });
    },
  )

  .get('/roles', (c) => {
    requireUser(c);
    return c.json({ roles: Object.entries(ROLES).map(([id, r]) => ({ id, name: r.name, perms: r.perms })) });
  });
