# ADR 0001: Stack i hosting

Status: przyjęty, 9 grudnia 2026 r.

## Kontekst

Brief (Project Definition, rozdz. 6) preferuje Next.js + TypeScript, PostgreSQL, Prisma/Drizzle, modularny monolit, multi-tenant, RBAC. Wzorcem operacyjnym jest projekt Dentuvi: Cloudflare Worker + Hono + D1 + statyczny interfejs + cron, bez serwerów. Decyzja Mateusza: Cloudflare + PostgreSQL (Neon, UE); 9 grudnia 2026 r. potwierdzone pozostanie na Cloudflare ze względu na koszty (alternatywą był Azure).

## Decyzja

- **Hosting:** Cloudflare Workers (API, cron) + Workers Static Assets (interfejs SPA), dedykowane konto Cloudflare tylko dla tej aplikacji (decyzja z 9 grudnia 2026 r.), oddzielne od Dentuvi i kont prywatnych: osobne rozliczenia, uprawnienia i dostęp zespołu.
- **Baza:** PostgreSQL w Neon (Frankfurt) przez Cloudflare Hyperdrive (pula połączeń). Izolacja klientów przez Row Level Security.
- **Backend:** TypeScript + Hono, moduły w `src/server/modules`, walidacja Zod, ORM Drizzle.
- **Frontend:** React + React Router + Tailwind CSS, komponenty w stylu shadcn/ui, budowany przez Vite z wtyczką Cloudflare.
- **Jakość:** Biome, TypeScript strict, Vitest; testy API na PGlite z prawdziwymi politykami RLS; CI w GitHub Actions.
- **Środowiska:** development, staging, production; wdrożenie przez GitHub Actions (staging automatycznie, produkcja ręcznie).

## Uzasadnienie

- PostgreSQL zamiast D1: ERP z finansami, historią udziałów i raportami potrzebuje transakcji interaktywnych, RLS, typów (numeric, jsonb, zakresy dat) i bazy bez limitu 10 GB na instancję.
- SPA zamiast Next.js: aplikacja jest za logowaniem, więc SSR i SEO nie dają wartości; Hono + React jest bliższe Dentuvi i prostsze w utrzymaniu na Workers niż Next.js przez adapter OpenNext. Stronę marketingową można zbudować osobno.
- RLS jako druga linia obrony: błąd w zapytaniu aplikacji nie ujawni danych innego klienta.

## Konsekwencje

- Drugi dostawca (Neon) i jego koszt; Smart Placement trzyma Workera blisko bazy.
- Wtyczka Cloudflare dla Vite w wersji 1.x (wersja 2 wymaga nowego CLI `cf`, na dziś w becie); migracja do v2 po wyjściu z bety.
- Zakres uprawnień na poziomie nieruchomości (brief: RBAC na poziomie organizacji, nieruchomości i modułu) dojdzie razem z modelem nieruchomości w Etapie 1.

## Otwarte założenie

Rozliczenia firm najmu z właścicielami lokali (Discovery v2, pytanie otwarte): model danych Etapu 1 przewiduje je od początku, a ekrany powstaną, gdy zapadnie decyzja.
