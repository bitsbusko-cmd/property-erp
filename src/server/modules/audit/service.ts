// Zapis zdarzeń do dziennika. Wywoływany wewnątrz tej samej transakcji co operacja, której dotyczy.

import type { Tx } from '../../db/client';
import { auditLog } from '../../db/schema';

export interface AuditInput {
  orgId: string | null;
  userId: string | null;
  action: string;
  entityType?: string;
  entityId?: string;
  data?: Record<string, unknown>;
  ip?: string | null;
}

export async function audit(tx: Tx, e: AuditInput): Promise<void> {
  await tx.insert(auditLog).values({
    orgId: e.orgId,
    userId: e.userId,
    action: e.action,
    entityType: e.entityType ?? null,
    entityId: e.entityId ?? null,
    data: e.data ?? null,
    ip: e.ip ?? null,
  });
}
