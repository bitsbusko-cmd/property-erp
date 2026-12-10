// Kształty odpowiedzi API używane przez interfejs.
import type { Permission, Role } from './rbac';

export interface OrgSummary {
  id: string;
  name: string;
  role: Role;
}

export interface Me {
  user: { id: string; email: string; fullName: string; totpEnabled: boolean };
  org: { id: string; name: string; modeRental: boolean; modeCommunity: boolean } | null;
  role: Role | null;
  permissions: Permission[];
  organizations: OrgSummary[];
}

export interface Member {
  userId: string;
  email: string;
  fullName: string;
  role: Role;
  status: string;
  createdAt: string;
}

export interface AuditEntry {
  id: number;
  action: string;
  entityType: string | null;
  entityId: string | null;
  data: Record<string, unknown> | null;
  userName: string | null;
  createdAt: string;
}

export interface ApiError {
  error: { code: string; message: string };
}
