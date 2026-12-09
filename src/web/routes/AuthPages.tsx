// Ekrany bez zalogowania: logowanie, rejestracja firmy, kod 2FA.
import { type FormEvent, type ReactNode, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Alert, Button, Field } from '../components/ui';
import { ApiError, api } from '../lib/api';
import { useAuth } from '../lib/auth';

function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="flex min-h-full items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="mt-1 mb-6 text-muted">{subtitle}</p>
        {children}
      </div>
    </div>
  );
}

function useSubmit(fn: (data: FormData) => Promise<void>) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await fn(new FormData(e.currentTarget));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Nie udało się połączyć z serwerem.');
    } finally {
      setBusy(false);
    }
  };
  return { error, busy, onSubmit };
}

export function LoginPage() {
  const { refresh } = useAuth();
  const navigate = useNavigate();
  const { error, busy, onSubmit } = useSubmit(async (d) => {
    const r = await api.post<{ mfaRequired: boolean }>('/auth/login', {
      email: d.get('email'),
      password: d.get('password'),
    });
    await refresh();
    navigate(r.mfaRequired ? '/kod' : '/');
  });
  return (
    <AuthLayout
      title="Zaloguj się"
      subtitle="Property ERP: nieruchomości, najem i wspólnoty w jednym miejscu."
    >
      <form onSubmit={onSubmit} className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <Field label="E-mail" name="email" type="email" autoComplete="username" required />
        <Field label="Hasło" name="password" type="password" autoComplete="current-password" required />
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? 'Logowanie…' : 'Zaloguj się'}
        </Button>
      </form>
      <p className="mt-6 text-sm text-muted">
        Nie masz konta?{' '}
        <Link to="/rejestracja" className="font-semibold text-accent">
          Załóż konto firmy
        </Link>
      </p>
    </AuthLayout>
  );
}

export function RegisterPage() {
  const { refresh } = useAuth();
  const navigate = useNavigate();
  const { error, busy, onSubmit } = useSubmit(async (d) => {
    await api.post('/auth/register', {
      orgName: d.get('orgName'),
      fullName: d.get('fullName'),
      email: d.get('email'),
      password: d.get('password'),
      modeRental: d.get('modeRental') === 'on',
      modeCommunity: d.get('modeCommunity') === 'on',
    });
    await refresh();
    navigate('/');
  });
  return (
    <AuthLayout
      title="Załóż konto firmy"
      subtitle="Start zajmuje minutę. Konfigurację dokończysz w aplikacji."
    >
      <form onSubmit={onSubmit} className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <Field label="Nazwa firmy" name="orgName" required autoComplete="organization" />
        <Field label="Imię i nazwisko" name="fullName" required autoComplete="name" />
        <Field label="E-mail" name="email" type="email" required autoComplete="email" />
        <Field
          label="Hasło"
          name="password"
          type="password"
          required
          minLength={12}
          autoComplete="new-password"
          hint="Co najmniej 12 znaków."
        />
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">Czym się zajmujesz?</legend>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="modeRental" defaultChecked /> Najem lokali
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="modeCommunity" /> Zarządzanie wspólnotami
          </label>
        </fieldset>
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? 'Zakładanie konta…' : 'Załóż konto'}
        </Button>
      </form>
      <p className="mt-6 text-sm text-muted">
        Masz już konto?{' '}
        <Link to="/logowanie" className="font-semibold text-accent">
          Zaloguj się
        </Link>
      </p>
    </AuthLayout>
  );
}

export function MfaPage() {
  const { refresh } = useAuth();
  const navigate = useNavigate();
  const { error, busy, onSubmit } = useSubmit(async (d) => {
    await api.post('/auth/mfa', { code: String(d.get('code') ?? '').replace(/\s/g, '') });
    await refresh();
    navigate('/');
  });
  return (
    <AuthLayout title="Weryfikacja dwuetapowa" subtitle="Wpisz 6-cyfrowy kod z aplikacji uwierzytelniającej.">
      <form onSubmit={onSubmit} className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <Field
          label="Kod"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          required
          autoFocus
        />
        <Button type="submit" disabled={busy} className="w-full">
          Potwierdź
        </Button>
      </form>
    </AuthLayout>
  );
}
