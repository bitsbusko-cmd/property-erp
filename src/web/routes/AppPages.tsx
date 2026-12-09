// Ekrany po zalogowaniu dostępne w Etapie 0.
import type { AuditEntry, Member } from '@shared/api-types';
import { ROLES, type Role } from '@shared/rbac';
import { CheckCircle2, Circle } from 'lucide-react';
import QRCode from 'qrcode';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Alert, Badge, Button, Card, Field, PageHeader, Select } from '../components/ui';
import { ApiError, api } from '../lib/api';
import { useAuth } from '../lib/auth';

const fmt = (iso: string) =>
  new Intl.DateTimeFormat('pl-PL', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Europe/Warsaw',
  }).format(new Date(iso));

export function TodayPage() {
  const { me } = useAuth();
  if (!me) return null;
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Dzień dobry' : hour < 18 ? 'Dzień dobry' : 'Dobry wieczór';
  const steps = [
    { done: true, label: 'Konto firmy założone', to: null },
    { done: me.user.totpEnabled, label: 'Włącz weryfikację dwuetapową', to: '/bezpieczenstwo' },
  ];
  return (
    <>
      <PageHeader
        title={`${greet}, ${me.user.fullName.split(' ')[0]}`}
        description="Tu będzie lista spraw, które dziś wymagają Twojej uwagi."
      />
      <Card>
        <h2 className="font-semibold">Pierwsze kroki</h2>
        <ul className="mt-4 space-y-3">
          {steps.map((s) => (
            <li key={s.label} className="flex items-center gap-3 text-sm">
              {s.done ? (
                <CheckCircle2 className="size-5 text-ok" />
              ) : (
                <Circle className="size-5 text-muted" />
              )}
              {s.to && !s.done ? (
                <Link to={s.to} className="font-semibold text-accent">
                  {s.label}
                </Link>
              ) : (
                <span className={s.done ? 'text-muted line-through' : ''}>{s.label}</span>
              )}
            </li>
          ))}
        </ul>
        <p className="mt-6 text-sm text-muted">
          Nieruchomości, lokale, umowy najmu i rozliczenia pojawią się tutaj w kolejnym etapie budowy.
        </p>
      </Card>
    </>
  );
}

export function TeamPage() {
  const { me, can, refresh } = useAuth();
  const [members, setMembers] = useState<Member[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setMembers((await api.get<{ members: Member[] }>('/org/members')).members);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const changeRole = async (userId: string, role: Role) => {
    setError(null);
    try {
      await api.patch(`/org/members/${userId}`, { role });
      await load();
      if (userId === me?.user.id) await refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Nie udało się zmienić roli.');
      await load();
    }
  };

  const editable = can('members.manage');
  return (
    <>
      <PageHeader title="Zespół" description="Osoby z dostępem do organizacji i ich role." />
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}
      <Card className="p-0">
        <table className="w-full text-sm">
          <thead className="border-b border-line text-left text-xs text-muted uppercase">
            <tr>
              <th className="px-6 py-3 font-semibold">Osoba</th>
              <th className="px-6 py-3 font-semibold">Rola</th>
              <th className="px-6 py-3 font-semibold">Od</th>
            </tr>
          </thead>
          <tbody>
            {members?.map((m) => (
              <tr key={m.userId} className="border-b border-line last:border-0">
                <td className="px-6 py-3">
                  <p className="font-semibold">{m.fullName}</p>
                  <p className="text-muted">{m.email}</p>
                </td>
                <td className="px-6 py-3">
                  {editable ? (
                    <Select
                      aria-label={`Rola: ${m.fullName}`}
                      value={m.role}
                      onChange={(e) => void changeRole(m.userId, e.target.value as Role)}
                    >
                      {Object.entries(ROLES).map(([id, r]) => (
                        <option key={id} value={id}>
                          {r.name}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <Badge>{ROLES[m.role]?.name ?? m.role}</Badge>
                  )}
                </td>
                <td className="px-6 py-3 text-muted">{fmt(m.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!members && <p className="px-6 py-8 text-center text-muted">Wczytywanie…</p>}
      </Card>
      <p className="mt-4 text-sm text-muted">Zapraszanie nowych osób e-mailem dojdzie w kolejnym etapie.</p>
    </>
  );
}

const ACTIONS: Record<string, string> = {
  'org.created': 'Założenie organizacji',
  'org.switched': 'Przełączenie organizacji',
  'auth.login': 'Logowanie',
  'auth.logout': 'Wylogowanie',
  'auth.mfa_passed': 'Weryfikacja dwuetapowa',
  'auth.mfa_enabled': 'Włączenie 2FA',
  'auth.mfa_disabled': 'Wyłączenie 2FA',
  'member.role_changed': 'Zmiana roli',
};

export function AuditPage() {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async (before?: number) => {
    setLoading(true);
    const r = await api.get<{ entries: AuditEntry[]; nextBefore: number | null }>(
      `/audit?limit=50${before ? `&before=${before}` : ''}`,
    );
    setEntries((e) => (before ? [...e, ...r.entries] : r.entries));
    setNext(r.nextBefore);
    setLoading(false);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <>
      <PageHeader
        title="Dziennik zdarzeń"
        description="Kto, co i kiedy zrobił w organizacji. Wpisów nie można zmienić ani usunąć."
      />
      <Card className="p-0">
        <ul>
          {entries.map((e) => (
            <li
              key={e.id}
              className="flex items-center justify-between gap-4 border-b border-line px-6 py-3 text-sm last:border-0"
            >
              <div>
                <p className="font-semibold">{ACTIONS[e.action] ?? e.action}</p>
                <p className="text-muted">
                  {e.userName ?? 'System'}
                  {e.action === 'member.role_changed' && e.data
                    ? ` · ${ROLES[e.data.from as Role]?.name ?? e.data.from} → ${ROLES[e.data.to as Role]?.name ?? e.data.to}`
                    : ''}
                </p>
              </div>
              <time className="shrink-0 text-muted" dateTime={e.createdAt}>
                {fmt(e.createdAt)}
              </time>
            </li>
          ))}
        </ul>
        {loading && <p className="px-6 py-8 text-center text-muted">Wczytywanie…</p>}
      </Card>
      {next && !loading && (
        <Button variant="secondary" className="mt-4" onClick={() => void load(next)}>
          Starsze wpisy
        </Button>
      )}
    </>
  );
}

export function SecurityPage() {
  const { me, refresh } = useAuth();
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const start = async () => {
    setError(null);
    const r = await api.post<{ secret: string; otpauthUrl: string }>('/me/totp/setup');
    setSetup({ secret: r.secret, qr: await QRCode.toDataURL(r.otpauthUrl, { margin: 1, width: 200 }) });
  };

  const submit = (path: string, done: string) => async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    try {
      await api.post(path, { code: String(new FormData(e.currentTarget).get('code') ?? '').trim() });
      setSetup(null);
      setNotice(done);
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Nie udało się.');
    }
  };

  if (!me) return null;
  return (
    <>
      <PageHeader title="Bezpieczeństwo konta" />
      <Card className="max-w-xl space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Weryfikacja dwuetapowa</h2>
          <Badge>{me.user.totpEnabled ? 'Włączona' : 'Wyłączona'}</Badge>
        </div>
        <p className="text-sm text-muted">
          Przy logowaniu poza hasłem podajesz kod z aplikacji uwierzytelniającej (np. Google Authenticator,
          Microsoft Authenticator, 1Password).
        </p>
        {notice && <Alert tone="ok">{notice}</Alert>}
        {error && <Alert>{error}</Alert>}
        {!me.user.totpEnabled && !setup && <Button onClick={() => void start()}>Włącz</Button>}
        {setup && (
          <form
            onSubmit={submit('/me/totp/enable', 'Weryfikacja dwuetapowa jest włączona.')}
            className="space-y-4"
          >
            <img
              src={setup.qr}
              alt="Kod QR do aplikacji uwierzytelniającej"
              className="size-[200px] rounded-lg border border-line"
            />
            <p className="text-sm text-muted">
              Zeskanuj kod albo wpisz klucz ręcznie:{' '}
              <code className="font-mono text-ink">{setup.secret}</code>
            </p>
            <Field
              label="Kod z aplikacji"
              name="code"
              inputMode="numeric"
              pattern="\d{6}"
              required
              autoComplete="one-time-code"
            />
            <Button type="submit">Potwierdź i włącz</Button>
          </form>
        )}
        {me.user.totpEnabled && (
          <form
            onSubmit={submit('/me/totp/disable', 'Weryfikacja dwuetapowa jest wyłączona.')}
            className="space-y-4"
          >
            <Field
              label="Aby wyłączyć, wpisz aktualny kod"
              name="code"
              inputMode="numeric"
              pattern="\d{6}"
              required
            />
            <Button type="submit" variant="secondary">
              Wyłącz
            </Button>
          </form>
        )}
      </Card>
    </>
  );
}
