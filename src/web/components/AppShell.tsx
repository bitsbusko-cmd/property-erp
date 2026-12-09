// Układ aplikacji: boczne menu, przełącznik organizacji, paleta poleceń (Ctrl K / ⌘ K).
import type { Permission } from '@shared/rbac';
import { ROLES } from '@shared/rbac';
import { History, House, LogOut, Search, ShieldCheck, Users } from 'lucide-react';
import { type ComponentType, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';

interface NavItem {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  perm?: Permission;
}

// Menu pokazuje tylko gotowe ekrany. Moduły domenowe (nieruchomości, najem, finanse…) dochodzą w kolejnych etapach.
const NAV: NavItem[] = [
  { to: '/', label: 'Dziś', icon: House },
  { to: '/zespol', label: 'Zespół', icon: Users, perm: 'members.read' },
  { to: '/dziennik', label: 'Dziennik zdarzeń', icon: History, perm: 'audit.read' },
  { to: '/bezpieczenstwo', label: 'Bezpieczeństwo konta', icon: ShieldCheck },
];

export function AppShell() {
  const { me, can, refresh } = useAuth();
  const navigate = useNavigate();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const items = NAV.filter((n) => !n.perm || can(n.perm));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
      if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) {
        e.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const logout = async () => {
    await api.post('/auth/logout');
    await refresh();
    navigate('/logowanie');
  };

  const switchOrg = async (orgId: string) => {
    await api.post('/me/org', { orgId });
    await refresh();
    navigate('/');
  };

  if (!me) return null;
  return (
    <div className="flex h-full">
      <aside className="flex w-64 shrink-0 flex-col border-r border-line bg-surface">
        <div className="border-b border-line p-4">
          {me.organizations.length > 1 ? (
            <select
              aria-label="Organizacja"
              value={me.org?.id ?? ''}
              onChange={(e) => void switchOrg(e.target.value)}
              className="w-full rounded-lg border border-line bg-surface px-2 py-1.5 text-sm font-semibold"
            >
              {me.organizations.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          ) : (
            <p className="truncate font-display font-semibold">{me.org?.name}</p>
          )}
          <p className="mt-0.5 text-xs text-muted">{me.role ? ROLES[me.role].name : 'Brak roli'}</p>
        </div>
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className="mx-3 mt-3 flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm text-muted hover:bg-canvas"
        >
          <Search className="size-4" /> Szukaj lub przejdź…
          <kbd className="ml-auto rounded border border-line px-1.5 text-[11px]">Ctrl K</kbd>
        </button>
        <nav aria-label="Główne menu" className="mt-3 flex-1 space-y-0.5 px-3">
          {items.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-semibold ${
                  isActive ? 'bg-accent-soft text-accent' : 'text-muted hover:bg-canvas hover:text-ink'
                }`
              }
            >
              <n.icon className="size-4" /> {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-line p-3">
          <p className="truncate px-3 text-sm font-semibold">{me.user.fullName}</p>
          <p className="truncate px-3 text-xs text-muted">{me.user.email}</p>
          <button
            type="button"
            onClick={() => void logout()}
            className="mt-2 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted hover:bg-canvas hover:text-ink"
          >
            <LogOut className="size-4" /> Wyloguj
          </button>
        </div>
      </aside>
      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-5xl px-8 py-8">
          <Outlet />
        </div>
      </main>
      {paletteOpen && <CommandPalette items={items} onClose={() => setPaletteOpen(false)} />}
    </div>
  );
}

function CommandPalette({ items, onClose }: { items: NavItem[]; onClose: () => void }) {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const results = useMemo(
    () => items.filter((i) => i.label.toLowerCase().includes(q.trim().toLowerCase())),
    [items, q],
  );

  useEffect(() => input.current?.focus(), []);
  const go = (i?: NavItem) => {
    if (!i) return;
    navigate(i.to);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-ink/30 pt-[15vh]">
      <button
        type="button"
        aria-label="Zamknij"
        className="absolute inset-0 cursor-default"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-label="Paleta poleceń"
        className="relative w-full max-w-lg overflow-hidden rounded-xl bg-surface shadow-2xl"
      >
        <input
          ref={input}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose();
            if (e.key === 'ArrowDown') setActive((a) => Math.min(a + 1, results.length - 1));
            if (e.key === 'ArrowUp') setActive((a) => Math.max(a - 1, 0));
            if (e.key === 'Enter') go(results[active]);
          }}
          placeholder="Przejdź do ekranu…"
          className="w-full border-b border-line px-4 py-3 text-[15px] outline-none"
        />
        <ul className="max-h-80 overflow-y-auto p-2">
          {results.map((r, i) => (
            <li key={r.to}>
              <button
                type="button"
                onClick={() => go(r)}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm ${i === active ? 'bg-accent-soft text-accent' : ''}`}
              >
                <r.icon className="size-4" /> {r.label}
              </button>
            </li>
          ))}
          {results.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-muted">Brak wyników.</li>
          )}
        </ul>
      </div>
    </div>
  );
}
