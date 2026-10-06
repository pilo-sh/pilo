import { describe, expect, it } from 'vitest';
import {
  InvitationNotPendingError,
  OrganizationsInvalidError,
  RoleProtectedError,
} from './errors.js';
import { Invitation } from './invitation.js';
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

  it('keeps today’s behaviour by default and refuses incoherent organization kinds', () => {
    expect(OrganizationSettings.initial().toState()).toMatchObject({
      autoCreateOrganization: true,
      personalOrganizationEnabled: false,
      autoCreatePersonalOrganization: false,
      teamOrganizationsEnabled: true,
    });
    const refused = (changes: Parameters<OrganizationSettings['change']>[0]) => () =>
      OrganizationSettings.initial().change(changes, now);
    // B2C: personal only, created automatically.
    const b2c = OrganizationSettings.initial();
    b2c.change(
      {
        autoCreateOrganization: false,
        teamOrganizationsEnabled: false,
        personalOrganizationEnabled: true,
        autoCreatePersonalOrganization: true,
      },
      now,
    );
    expect(b2c.autoCreatePersonalOrganization).toBe(true);
    expect(refused({ autoCreatePersonalOrganization: true })).toThrow(OrganizationsInvalidError);
    expect(refused({ teamOrganizationsEnabled: false })).toThrow(OrganizationsInvalidError);
    expect(
      refused({ personalOrganizationEnabled: true, autoCreatePersonalOrganization: true }),
    ).toThrow(OrganizationsInvalidError);
    expect(
      refused({
        autoCreateOrganization: false,
        teamOrganizationsEnabled: false,
        personalOrganizationEnabled: false,
      }),
    ).toThrow(OrganizationsInvalidError);
  });

  it('validates and fills the links of the front, keeping fields left out', () => {
    const settings = OrganizationSettings.initial();
    settings.change({ invitationUrlTemplate: 'https://app.example.com/invite/{token}' }, now);
    settings.change(
      { accessRequestUrlTemplate: 'https://app.example.com/o/{organizationId}' },
      now,
    );
    expect(settings.invitationUrl('a b')).toBe('https://app.example.com/invite/a%20b');
    expect(settings.accessRequestUrl('org_1', 'acr_1')).toBe('https://app.example.com/o/org_1');
    for (const invitationUrlTemplate of [
      'https://app.example.com/invite',
      'ftp://app.example.com/{token}',
      '/invite/{token}',
      'https://app.example.com/{token}/{token}',
    ]) {
      expect(() => settings.change({ invitationUrlTemplate }, now)).toThrow(
        OrganizationsInvalidError,
      );
    }
    expect(() =>
      settings.change({ accessRequestUrlTemplate: 'https://app.example.com/requests' }, now),
    ).toThrow(OrganizationsInvalidError);
  });
});

describe('Invitation', () => {
  it('expires after seven days and can be reissued', () => {
    const invitation = Invitation.issue({
      id: 'inv_1',
      organizationId: 'org_1',
      email: 'Bob@Example.com',
      roleId: 'rol_builtin_member',
      tokenHash: 'h1',
      invitedBy: 'usr_ada',
      now,
    });
    expect(invitation.email).toBe('bob@example.com');
    const later = new Date(now.getTime() + 7 * 86_400_000);
    expect(invitation.statusAt(later)).toBe('expired');
    expect(() => invitation.accept('usr_bob', later)).toThrow(InvitationNotPendingError);
    invitation.reissue({
      roleId: 'rol_builtin_admin',
      tokenHash: 'h2',
      invitedBy: 'usr_ada',
      now: later,
    });
    invitation.accept('usr_bob', later);
    expect(invitation.statusAt(later)).toBe('accepted');
  });
});
