# Property ERP

Platforma SaaS do zarządzania nieruchomościami: najem lokali i wspólnoty mieszkaniowe na wspólnym rdzeniu (nieruchomości, lokale, osoby, umowy, naliczenia, płatności, zgłoszenia, dokumenty, AI). Rynek wejścia: Polska; segmenty: zarządcy 1–300 wspólnot i firmy najmu 1–300 lokali. Kolejność wydań: rdzeń + Najem (MVP 1), potem pełna Wspólnota (MVP 2).

Dokumenty produktowe (Google Drive, folder „Property Management”): Project Definition, Product Discovery v2.

## Stan: Etap 0 (fundament platformy)

| Obszar              | Co działa                                                                                                                                         |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Samoobsługowy start | Rejestracja firmy z wyborem trybów (Najem, Wspólnota), konto właściciela, sesja                                                                   |
| Logowanie           | Hasła PBKDF2-SHA256, sesje w ciasteczku HttpOnly (12 h, w bazie tylko skrót tokenu), blokada po 8 nieudanych próbach na 15 min                    |
| 2FA                 | TOTP (RFC 6238) z kodem QR, ochrona przed ponownym użyciem kodu                                                                                   |
| Multi-tenant        | Organizacja = klient; osoba może należeć do wielu organizacji i przełączać się między nimi; izolacja danych przez Row Level Security w PostgreSQL |
| Role i uprawnienia  | 14 ról z briefu i Discovery (`src/shared/rbac.ts`), egzekwowane w API i w interfejsie; ochrona ostatniego właściciela                             |
| Dziennik zdarzeń    | Logowania, 2FA, zmiany ról, przełączenia organizacji; tylko dopisywanie (rola aplikacji nie ma UPDATE/DELETE)                                     |
| Interfejs           | Ekran „Dziś”, zespół, dziennik zdarzeń, bezpieczeństwo konta, paleta poleceń (Ctrl K / ⌘ K, „/”)                                                  |

Poza Etapem 0 (kolejne etapy): model nieruchomości i lokali, tryb Najem, zaproszenia e-mail, dokumenty w R2, płatności, AI.

## Architektura

Modularny monolit w TypeScript na Cloudflare, wzorowany na Dentuvi (Worker + Hono + zasoby statyczne + cron), z PostgreSQL zamiast D1. Uzasadnienie: [docs/adr/0001-stack.md](docs/adr/0001-stack.md).

```
src/
  server/            Worker: API (Hono) i zadania cykliczne
    app.ts           middleware bezpieczeństwa, sesja, montowanie modułów
    db/              schemat (Drizzle) i dostęp do bazy z kontekstem organizacji (withContext)
    modules/<moduł>/ routes.ts + service.ts dla każdego modułu (auth, tenancy, audit, …)
    lib/             błędy HTTP, kryptografia, pomocnicze funkcje żądań
  shared/            kod wspólny API i interfejsu: role/uprawnienia, typy odpowiedzi
  web/               interfejs: React + React Router + Tailwind
migrations/          migracje SQL (Drizzle Kit + własne, np. polityki RLS)
tests/server/        testy jednostkowe i API na PGlite (prawdziwy PostgreSQL w procesie)
```

Zasady:

- Każde zapytanie do danych organizacji idzie przez `withContext(db, { orgId, userId }, fn)`: transakcja z `SET LOCAL app.org_id/app.user_id`. Polityki RLS odcinają dane innych organizacji nawet wtedy, gdy w zapytaniu zabraknie filtra.
- Aplikacja łączy się rolą z grupy `app_runtime` (bez praw właściciela tabel); migracje wykonuje rola właściciela schematu.
- Operacje finansowe w transakcjach, zdarzenie w dzienniku w tej samej transakcji co operacja.
- Nowa tabela organizacji: kolumna `org_id`, `ENABLE` + `FORCE ROW LEVEL SECURITY`, polityka, `GRANT` dla `app_runtime`, test izolacji.

## Praca lokalna

Wymagania: Node 22+, Docker (lokalny PostgreSQL).

```sh
npm install
npm run db:up                    # PostgreSQL 17 w Dockerze (rola app_login ∈ app_runtime)
cp .dev.vars.example .dev.vars
DATABASE_URL=postgres://app:app@localhost:5432/property_erp npm run db:migrate
npm run dev                      # http://localhost:5173
```

Testy nie wymagają Dockera: `npm test` uruchamia PostgreSQL w procesie (PGlite) z tymi samymi migracjami i politykami RLS. Pełne sprawdzenie przed commitem: `npm run check` (Biome, TypeScript, testy).

Zmiana schematu: edytuj `src/server/db/schema.ts`, potem `npm run db:generate`. Polityki RLS i uprawnienia dopisuj jako migrację własną (`npx drizzle-kit generate --custom --name <nazwa>`).

## Środowiska i wdrożenie

| Środowisko  | Worker                 | Baza (Neon, region Frankfurt)  | Wdrożenie                              |
| ----------- | ---------------------- | ------------------------------ | -------------------------------------- |
| development | `vite dev` lokalnie    | Docker albo gałąź `dev` w Neon | —                                      |
| staging     | `property-erp-staging` | gałąź `staging`                | automatycznie po merge do `main`       |
| production  | `property-erp`         | gałąź `main`                   | ręcznie: Actions › Deploy › production |

Jednorazowa konfiguracja (dedykowane konto Cloudflare tylko dla tej aplikacji, oddzielne od Dentuvi i kont prywatnych):

1. Cloudflare: plan Workers Paid; R2 (na dokumenty, od Etapu 1).
2. Neon: projekt w regionie AWS Frankfurt (eu-central-1), gałęzie `main` i `staging`. W każdej gałęzi utwórz rolę aplikacji: `CREATE ROLE app_login LOGIN PASSWORD '…' IN ROLE app_runtime;` (po pierwszej migracji, która zakłada `app_runtime`).
3. Hyperdrive: dla każdej gałęzi `npx wrangler hyperdrive create property-erp-<env> --connection-string="postgres://app_login:…@…neon.tech/neondb?sslmode=require"` i wpisz zwrócone `id` do `wrangler.jsonc` (sekcje `env.staging` i `env.production`).
4. GitHub › Settings › Environments: `staging` i `production` (dla produkcji zalecane wymaganie akceptacji). Sekrety w każdym: `CLOUDFLARE_API_TOKEN` (uprawnienia: Workers Scripts Edit, Hyperdrive Edit), `CLOUDFLARE_ACCOUNT_ID`, `DATABASE_URL` (połączenie roli właściciela do migracji).

Bez sekretów workflow Deploy kończy się komunikatem i niczego nie wdraża.

## Bezpieczeństwo i RODO

- Dane w UE: Neon Frankfurt, Hyperdrive, Workers z Smart Placement przy bazie.
- CSP i nagłówki bezpieczeństwa, ochrona CSRF (Origin + wymagany JSON dla zmian), ciasteczka `Secure` poza lokalnym środowiskiem.
- Kopie zapasowe: Neon point-in-time restore (zakres zależy od planu); procedura odtworzenia do opisania przed pierwszym klientem.
