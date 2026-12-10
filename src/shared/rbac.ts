// Katalog uprawnień i ról. Wspólny dla API (egzekwowanie) i interfejsu (ukrywanie niedostępnych akcji).
// Role odpowiadają grupom użytkowników z Project Definition (rozdz. 3) oraz najemcy z Discovery v2.
// Uprawnienia modułów domenowych dochodzą razem z modułami; Etap 0 obejmuje platformę.

export const PERMISSIONS = {
  'org.manage': 'Ustawienia organizacji',
  'members.read': 'Zespół: podgląd',
  'members.manage': 'Zespół: zapraszanie i zmiana ról',
  'audit.read': 'Dziennik zdarzeń',
  'portfolio.read': 'Nieruchomości i lokale: podgląd',
  'portfolio.manage': 'Nieruchomości i lokale: zmiany',
  'finance.read': 'Finanse: podgląd',
  'finance.manage': 'Finanse: naliczenia, płatności, księgowanie',
  'finance.approve': 'Finanse: akceptacja wydatków',
  'utilities.manage': 'Media i liczniki',
  'maintenance.read': 'Zgłoszenia i zlecenia: podgląd',
  'maintenance.manage': 'Zgłoszenia i zlecenia: obsługa',
  'compliance.manage': 'Obowiązki i przeglądy',
  'documents.read': 'Dokumenty: podgląd',
  'documents.manage': 'Dokumenty: dodawanie i zmiany',
  'self.portal': 'Portal: własny lokal, saldo, zgłoszenia',
} as const;

export type Permission = keyof typeof PERMISSIONS;
const ALL = Object.keys(PERMISSIONS) as Permission[];
const without = (...p: Permission[]) => ALL.filter((x) => !p.includes(x));
const READ_ALL: Permission[] = ALL.filter((p) => p.endsWith('.read'));

export const ROLES = {
  owner: { name: 'Właściciel firmy', perms: ALL },
  operations_director: { name: 'Dyrektor operacyjny', perms: without('org.manage') },
  property_manager: {
    name: 'Zarządca nieruchomości',
    perms: [
      'members.read',
      'portfolio.read',
      'portfolio.manage',
      'finance.read',
      'maintenance.read',
      'maintenance.manage',
      'compliance.manage',
      'documents.read',
      'documents.manage',
      'utilities.manage',
    ],
  },
  community_administrator: {
    name: 'Administrator wspólnoty',
    perms: [
      'portfolio.read',
      'maintenance.read',
      'maintenance.manage',
      'compliance.manage',
      'documents.read',
      'documents.manage',
    ],
  },
  accountant: {
    name: 'Księgowy',
    perms: ['portfolio.read', 'finance.read', 'finance.manage', 'documents.read', 'documents.manage'],
  },
  utilities_specialist: {
    name: 'Specjalista ds. rozliczeń mediów',
    perms: ['portfolio.read', 'utilities.manage', 'finance.read', 'documents.read'],
  },
  technical_inspector: {
    name: 'Inspektor techniczny',
    perms: ['portfolio.read', 'compliance.manage', 'maintenance.read', 'documents.read', 'documents.manage'],
  },
  maintenance_technician: {
    name: 'Konserwator / serwis',
    perms: ['portfolio.read', 'maintenance.read', 'maintenance.manage', 'documents.read'],
  },
  board_member: {
    name: 'Członek zarządu wspólnoty',
    perms: ['portfolio.read', 'finance.read', 'finance.approve', 'maintenance.read', 'documents.read'],
  },
  auditor: { name: 'Audytor / kontroler', perms: [...READ_ALL, 'audit.read'] },
  vendor: { name: 'Dostawca / wykonawca', perms: ['maintenance.read'] },
  unit_owner: { name: 'Właściciel lokalu', perms: ['self.portal'] },
  resident: { name: 'Mieszkaniec', perms: ['self.portal'] },
  tenant: { name: 'Najemca', perms: ['self.portal'] },
} as const satisfies Record<string, { name: string; perms: readonly Permission[] }>;

export type Role = keyof typeof ROLES;
export const isRole = (r: string): r is Role => Object.hasOwn(ROLES, r);
export const permsOf = (role: string): Permission[] => (isRole(role) ? [...ROLES[role].perms] : []);
