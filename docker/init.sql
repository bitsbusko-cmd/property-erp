-- Rola aplikacji bez uprawnień właściciela: podlega politykom RLS. Migracje nadają jej prawa do tabel.
CREATE ROLE app_runtime NOLOGIN;
CREATE ROLE app_login LOGIN PASSWORD 'app_login' IN ROLE app_runtime;
