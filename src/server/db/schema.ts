// Schemat bazy Etapu 0: platforma (organizacje, użytkownicy, członkostwa, sesje, dziennik zdarzeń).
// Tabele należące do organizacji mają kolumnę org_id i polityki RLS (patrz migrations/0001_rls.sql).
import { sql } from 'drizzle-orm';
import {
  bigserial,
  boolean,
  index,
  inet,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

/** Klient platformy (tenant): firma zarządzająca, firma najmu albo inwestor. */
export const organizations = pgTable('organizations', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  // Tryby pracy na wspólnym rdzeniu (Discovery v2): Najem w MVP 1, Wspólnota w MVP 2.
  modeRental: boolean('mode_rental').notNull().default(true),
  modeCommunity: boolean('mode_community').notNull().default(false),
  country: text('country').notNull().default('PL'),
  timezone: text('timezone').notNull().default('Europe/Warsaw'),
  createdAt: createdAt(),
});

/** Konto osoby. Jedna osoba może należeć do wielu organizacji (np. księgowa obsługująca kilku zarządców). */
export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: text('email').notNull(),
    fullName: text('full_name').notNull(),
    passwordHash: text('password_hash').notNull(),
    totpSecret: text('totp_secret'),
    totpEnabled: boolean('totp_enabled').notNull().default(false),
    // Ostatni użyty krok TOTP: ten sam kod nie zadziała drugi raz (ochrona przed powtórzeniem).
    totpLastStep: integer('totp_last_step'),
    failedLogins: integer('failed_logins').notNull().default(0),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('users_email_lower_uq').on(sql`lower(${t.email})`)],
);

/** Rola osoby w organizacji. Zakres (np. wybrane nieruchomości) dojdzie razem z modelem nieruchomości. */
export const memberships = pgTable(
  'memberships',
  {
    orgId: uuid('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').notNull(),
    status: text('status').notNull().default('active'),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.userId] }), index('memberships_user_idx').on(t.userId)],
);

/** Sesja logowania. W bazie trzymamy tylko skrót SHA-256 tokenu z ciasteczka. */
export const sessions = pgTable(
  'sessions',
  {
    tokenHash: text('token_hash').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    orgId: uuid('org_id').references(() => organizations.id, { onDelete: 'set null' }),
    mfaPassed: boolean('mfa_passed').notNull().default(false),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
    ip: inet('ip'),
    userAgent: text('user_agent'),
    createdAt: createdAt(),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);

/** Dziennik zdarzeń: tylko dopisywanie (rola aplikacji nie ma UPDATE ani DELETE). */
export const auditLog = pgTable(
  'audit_log',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    orgId: uuid('org_id').references(() => organizations.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    entityType: text('entity_type'),
    entityId: text('entity_id'),
    data: jsonb('data').$type<Record<string, unknown>>(),
    ip: inet('ip'),
    createdAt: createdAt(),
  },
  (t) => [index('audit_org_created_idx').on(t.orgId, t.createdAt)],
);
