import { describe, expect, it } from 'vitest';
import { PERMISSIONS, permsOf, ROLES } from '../../src/shared/rbac';

describe('role i uprawnienia', () => {
  it('każda rola używa tylko znanych uprawnień', () => {
    for (const [id, role] of Object.entries(ROLES)) {
      for (const p of role.perms) expect(Object.hasOwn(PERMISSIONS, p), `${id}: ${p}`).toBe(true);
    }
  });
  it('właściciel ma wszystko, mieszkaniec tylko portal', () => {
    expect(permsOf('owner')).toHaveLength(Object.keys(PERMISSIONS).length);
    expect(permsOf('resident')).toEqual(['self.portal']);
    expect(permsOf('nie-ma-takiej')).toEqual([]);
  });
  it('audytor czyta, ale niczego nie zmienia', () => {
    const p = permsOf('auditor');
    expect(p).toContain('audit.read');
    expect(p.some((x) => x.endsWith('.manage') || x.endsWith('.approve'))).toBe(false);
  });
});
