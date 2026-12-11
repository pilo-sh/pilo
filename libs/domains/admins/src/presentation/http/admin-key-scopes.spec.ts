import { describe, expect, it } from 'vitest';
import { adminKeyScopesFor, adminKeyScopesOf } from './admin-key-scopes.js';
import { ADMIN_ROLE_SCOPES } from './admins.constants.js';

describe('admin key scopes (ADR-024 § 3)', () => {
  it("are a role's admin scopes but the refused ones, and never a delegation scope", () => {
    for (const role of ['owner', 'admin', 'read-only'] as const) {
      const scopes = adminKeyScopesFor(role);
      expect(scopes.every((scope) => ADMIN_ROLE_SCOPES[role].includes(scope))).toBe(true);
      for (const refused of [
        'admin.admins.read',
        'admin.admins.manage',
        'admin.admin-keys.read',
        'admin.admin-keys.manage',
        'admin.api-keys.manage',
      ]) {
        expect(scopes).not.toContain(refused);
      }
      expect(scopes.some((scope) => scope.startsWith('admin.api-keys.grant.'))).toBe(false);
    }
    expect(adminKeyScopesFor('owner')).toEqual(adminKeyScopesFor('admin'));
    expect(adminKeyScopesFor('owner')).toContain('admin.audit.read');
    expect(adminKeyScopesFor('read-only').every((scope) => scope.endsWith('.read'))).toBe(true);
    expect(adminKeyScopesFor('read-only')).not.toContain('admin.audit.read');
    expect(adminKeyScopesOf(['admin.catalog.write', 'admin.admins.manage', 'nonsense'])).toEqual([
      'admin.catalog.write',
    ]);
  });
});
