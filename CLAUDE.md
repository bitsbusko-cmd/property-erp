# Property ERP: zasady pracy w repozytorium

- Język interfejsu, komunikatów błędów i komentarzy: polski. Nazwy w kodzie: angielskie.
- Przed commitem: `npm run check` (Biome, TypeScript, testy). Testy działają na PGlite i nie wymagają Dockera.
- Dane organizacji czytaj i zapisuj wyłącznie przez `withContext` (src/server/db/client.ts). Nie omijaj RLS.
- Nowa tabela organizacji: `org_id`, `ENABLE` + `FORCE ROW LEVEL SECURITY`, polityka, `GRANT ... TO app_runtime`, test izolacji w tests/server.
- Uprawnienia: katalog w src/shared/rbac.ts; w API `requirePerm(c, '...')`, w interfejsie `useAuth().can('...')`.
- Operacje zmieniające dane zapisują zdarzenie (`audit`) w tej samej transakcji.
- Nie pokazuj w interfejsie funkcji, które nie działają. Ekrany przyszłych modułów dochodzą razem z modułem.
- Migracje: `npm run db:generate` po zmianie schematu; polityki RLS jako migracja własna.
- Podstawy prawne w funkcjach (obowiązki, terminy) zawsze z odwołaniem do ISAP i datą weryfikacji.
