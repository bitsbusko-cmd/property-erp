import { zValidator } from '@hono/zod-validator';
import type { AuditEntry } from '@shared/api-types';
import { and, desc, eq, lt } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { withContext } from '../../db/client';
import { auditLog, users } from '../../db/schema';
import { requirePerm } from '../../lib/http';
import type { AppEnv } from '../../types';

export const auditRoutes = new Hono<AppEnv>().get(
  '/',
  zValidator(
    'query',
    z.object({
      limit: z.coerce.number().int().min(1).max(200).default(50),
      before: z.coerce.number().int().positive().optional(),
    }),
  ),
  async (c) => {
    const s = requirePerm(c, 'audit.read');
    const { limit, before } = c.req.valid('query');
    const rows = await withContext(c.get('db'), { orgId: s.orgId, userId: s.userId }, (tx) =>
      tx
        .select({
          id: auditLog.id,
          action: auditLog.action,
          entityType: auditLog.entityType,
          entityId: auditLog.entityId,
          data: auditLog.data,
          userName: users.fullName,
          createdAt: auditLog.createdAt,
        })
        .from(auditLog)
        .leftJoin(users, eq(users.id, auditLog.userId))
        .where(and(eq(auditLog.orgId, s.orgId), before ? lt(auditLog.id, before) : undefined))
        .orderBy(desc(auditLog.id))
        .limit(limit),
    );
    const entries: AuditEntry[] = rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
    return c.json({ entries, nextBefore: entries.length === limit ? entries.at(-1)?.id : null });
  },
);
