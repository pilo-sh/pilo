import { describe, expect, it } from 'vitest';
import { OrganizationsInvalidError, RoleProtectedError } from './errors.js';
import { OrganizationSettings } from './organization-settings.js';
import { Role } from './role.js';

const now = new Date('2026-10-05T10:00:00Z');

describe('Role', () => {
  it('accepts the permissions of its scope and custom ones', () => {
    const role = Role.define({
      id: 'rol_1',
      name: ' Client ',
      scope: 'organization',
      permissions: ['project.view', 'pilo:apps.publish', 'project.view'],
      now,
    });
    expect(role.toState()).toMatchObject({
      name: 'Client',
      permissions: ['project.view', 'pilo:apps.publish'],
    });
    expect(role.grants('pilo:apps.publish')).toBe(true);
    expect(role.grants('members.manage')).toBe(false);
  });

  it('refuses organization permissions on project roles and unknown permissions', () => {
    expect(() =>
      Role.define({
        id: 'rol_1',
        name: 'Reviewer',
        scope: 'project',
        permissions: ['members.manage'],
        now,
      }),
    ).toThrow(OrganizationsInvalidError);
    expect(() =>
      Role.define({
        id: 'rol_1',
        name: 'X',
        scope: 'organization',
        permissions: ['delete.everything'],
        now,
      }),
    ).toThrow(OrganizationsInvalidError);
  });

  it('gives every permission to the owner and protects it', () => {
    const owner = Role.restore({
      id: 'rol_builtin_owner',
      key: 'owner',
      name: 'Owner',
      scope: 'organization',
      permissions: [],
      createdAt: now,
      updatedAt: now,
    });
    expect(owner.grants('organization.delete')).toBe(true);
    expect(owner.grants('pilo:apps.publish')).toBe(true);
    expect(owner.permissions).toContain('billing.manage');
    expect(() => owner.change({ name: 'Boss', now })).toThrow(RoleProtectedError);
    expect(() => owner.assertDeletable()).toThrow(RoleProtectedError);
  });

  it('lets built-in roles be adjusted but not deleted', () => {
    const member = Role.restore({
      id: 'rol_builtin_member',
      key: 'member',
      name: 'Member',
      scope: 'organization',
      permissions: ['project.view'],
      createdAt: now,
      updatedAt: now,
    });
    member.change({ name: 'Collaborator', permissions: ['project.view', 'project.edit'], now });
    expect(member.toState()).toMatchObject({
      name: 'Collaborator',
      permissions: ['project.edit', 'project.view'],
    });
    expect(() => member.assertDeletable()).toThrow(RoleProtectedError);
  });
});

describe('OrganizationSettings', () => {
  it('builds the default organization name', () => {
    const settings = OrganizationSettings.initial();
    settings.change(
      { autoCreateOrganization: true, defaultOrganizationName: 'Espace de {firstName}' },
      now,
    );
    expect(settings.defaultNameFor('Ada')).toBe('Espace de Ada');
  });
});
