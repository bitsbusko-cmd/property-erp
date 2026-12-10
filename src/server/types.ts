import type { Permission, Role } from '@shared/rbac';
import type { Db } from './db/client';
import type { Env } from './env';

export interface SessionInfo {
  tokenHash: string;
  userId: string;
  email: string;
  fullName: string;
  totpEnabled: boolean;
  mfaPassed: boolean;
  orgId: string | null;
  role: Role | null;
  permissions: Set<Permission>;
}

export interface AppVariables {
  db: Db;
  session: SessionInfo | null;
}

export type AppEnv = { Bindings: Env; Variables: AppVariables };

/** Skąd aplikacja bierze bazę: w Workerze z Hyperdrive, w testach z PGlite. */
export interface AppDeps {
  getDb(env: Env): { db: Db; close?: () => Promise<void> };
}
