-- Izolacja danych klientów (multi-tenant) na poziomie bazy: Row Level Security.
-- Aplikacja w każdej transakcji ustawia app.org_id i app.user_id (SET LOCAL przez set_config(..., true)).
-- Aplikacja łączy się rolą należącą do app_runtime: bez praw właściciela tabel i bez BYPASSRLS.

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime') THEN
    CREATE ROLE app_runtime NOLOGIN;
  END IF;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_org_id() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.org_id', true), '')::uuid $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_user_id() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO app_runtime;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON organizations, users, memberships, sessions TO app_runtime;
--> statement-breakpoint
GRANT SELECT, INSERT ON audit_log TO app_runtime;
--> statement-breakpoint
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_runtime;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_org_id(), app_user_id() TO app_runtime;
--> statement-breakpoint

ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE organizations FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY organizations_read ON organizations FOR SELECT USING (
  id = app_org_id()
  OR EXISTS (SELECT 1 FROM memberships m WHERE m.org_id = organizations.id AND m.user_id = app_user_id())
);
--> statement-breakpoint
-- Samoobsługowa rejestracja zakłada organizację, zanim istnieje kontekst organizacji.
CREATE POLICY organizations_insert ON organizations FOR INSERT WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY organizations_update ON organizations FOR UPDATE USING (id = app_org_id()) WITH CHECK (id = app_org_id());
--> statement-breakpoint

ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE memberships FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Osoba widzi własne członkostwa (lista organizacji do przełączenia) i członków bieżącej organizacji.
CREATE POLICY memberships_read ON memberships FOR SELECT USING (org_id = app_org_id() OR user_id = app_user_id());
--> statement-breakpoint
CREATE POLICY memberships_write ON memberships FOR ALL USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());
--> statement-breakpoint

ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE audit_log FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY audit_read ON audit_log FOR SELECT USING (org_id = app_org_id());
--> statement-breakpoint
-- Zdarzenia bez organizacji (np. nieudane logowanie) zapisujemy z org_id = NULL.
CREATE POLICY audit_insert ON audit_log FOR INSERT WITH CHECK (org_id IS NULL OR org_id = app_org_id());
