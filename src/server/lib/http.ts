import type { Permission } from '@shared/rbac';
import type { Context } from 'hono';
import type { AppEnv, SessionInfo } from '../types';
import { forbidden, HttpError, unauthorized } from './errors';

export const clientIp = (c: Context<AppEnv>) => c.req.header('cf-connecting-ip') ?? null;

/** Wymaga zalogowanej sesji (z przejściem 2FA, jeśli włączone) i wybranej organizacji. */
export function requireOrg(c: Context<AppEnv>): SessionInfo & { orgId: string } {
  const s = requireUser(c);
  if (!s.orgId) throw forbidden('Wybierz organizację.');
  return s as SessionInfo & { orgId: string };
}

export function requireUser(c: Context<AppEnv>): SessionInfo {
  const s = c.get('session');
  if (!s) throw unauthorized();
  if (s.totpEnabled && !s.mfaPassed)
    throw new HttpError(401, 'mfa_required', 'Wpisz kod z aplikacji uwierzytelniającej.');
  return s;
}

export function requirePerm(c: Context<AppEnv>, ...perms: Permission[]): SessionInfo & { orgId: string } {
  const s = requireOrg(c);
  if (!perms.some((p) => s.permissions.has(p))) throw forbidden();
  return s;
}
