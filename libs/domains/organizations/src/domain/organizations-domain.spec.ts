import { describe, expect, it } from 'vitest';
import {
  InvitationNotPendingError,
  OrganizationsInvalidError,
  RoleProtectedError,
} from './errors.js';
import { Invitation } from './invitation.js';
import { Organization } from './organization.js';
import {
  activityCategoryOf,
  activityEntryOf,
  invitationSent,
  isOutboundEvent,
  memberJoined,
  memberRemoved,
  memberRoleChanged,
  organizationDeleted,
} from './organization-activity.js';
import { OrganizationSettings } from './organization-settings.js';
import { Role } from './role.js';

const now = new Date('2026-10-05T10:00:00Z');

describe('Role', () => {
  it('accepts the permissions of its scope and custom ones', () => {
    const role = Role.define({
      id: 'rol_1',
      name: ' Client ',
      scope: 'organization',
      permissions: ['project.view', 'studio:apps.publish', 'project.view'],
      now,
    });
    expect(role.toState()).toMatchObject({
      name: 'Client',
      permissions: ['project.view', 'studio:apps.publish'],
    });
    expect(role.grants('studio:apps.publish')).toBe(true);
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
    expect(owner.grants('studio:apps.publish')).toBe(true);
    expect(owner.permissions).toContain('billing.manage');
    expect(() => owner.change({ name: 'Boss', now })).toThrow(RoleProtectedError);
    expect(() => owner.assertDeletable()).toThrow(RoleProtectedError);
  });

  it("lists the custom permissions of the application's roles among the owner's (#473)", () => {
    const state = {
      id: 'rol_builtin_owner',
      key: 'owner' as const,
      name: 'Owner',
      scope: 'organization' as const,
      permissions: ['organization.delete'],
      createdAt: now,
      updatedAt: now,
    };
    const owner = Role.restore(state, [
      'sample:deploy',
      'project.view',
      'studio:apps.publish',
      'sample:deploy',
    ]);
    expect(owner.permissions).toEqual(
      expect.arrayContaining(['organization.delete', 'sample:deploy', 'studio:apps.publish']),
    );
    expect(owner.permissions.filter((permission) => permission.includes(':'))).toEqual([
      'sample:deploy',
      'studio:apps.publish',
    ]);
    // Another role keeps its own permissions only.
    const member = Role.restore({ ...state, id: 'rol_builtin_member', key: 'member' }, [
      'sample:deploy',
    ]);
    expect(member.permissions).toEqual(['organization.delete']);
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
      ensurePersonalOrganization: false,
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
        ensurePersonalOrganization: true,
      },
      now,
    );
    expect(b2c.ensurePersonalOrganization).toBe(true);
    expect(refused({ ensurePersonalOrganization: true })).toThrow(OrganizationsInvalidError);
    expect(refused({ teamOrganizationsEnabled: false })).toThrow(OrganizationsInvalidError);
    expect(
      refused({ personalOrganizationEnabled: true, ensurePersonalOrganization: true }),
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

describe('organization activity', () => {
  it('keeps the sales events of an organization, under their own type', () => {
    const entry = activityEntryOf({
      type: 'subscription.started',
      data: { organizationId: 'org_1', subscriptionId: 'sub_1' },
      occurredAt: now,
    });
    expect(entry).toMatchObject({
      organizationId: 'org_1',
      category: 'sales',
      type: 'subscription.started',
      data: { subscriptionId: 'sub_1' },
      occurredAt: now,
    });
    expect(entry?.id).toMatch(/^act_/);
  });

  it('skips events it does not keep or that name no organization', () => {
    expect(activityCategoryOf('checkout.expired')).toBeNull();
    expect(
      activityEntryOf({
        type: 'checkout.expired',
        data: { organizationId: 'org_1' },
        occurredAt: now,
      }),
    ).toBeNull();
    expect(activityEntryOf({ type: 'purchase.completed', data: {}, occurredAt: now })).toBeNull();
  });

  it('reports members and a deleted organization with ids only, to send them outside', () => {
    const later = new Date(now.getTime() + 60_000);
    const membership = {
      id: 'mem_1',
      organizationId: 'org_1',
      accountId: 'usr_bob',
      roleId: 'rol_builtin_member',
      createdAt: now,
      updatedAt: now,
    };
    const member = {
      organizationId: 'org_1',
      membershipId: 'mem_1',
      accountId: 'usr_bob',
      roleId: 'rol_builtin_member',
    };
    // The member acts when they create or accept; whoever accepted their request otherwise.
    expect(memberJoined(membership, 'invitation')).toEqual({
      type: 'member.joined',
      data: { ...member, actorAccountId: 'usr_bob', via: 'invitation' },
      occurredAt: now,
    });
    expect(memberJoined(membership, 'access_request', 'usr_ada').data).toMatchObject({
      actorAccountId: 'usr_ada',
      via: 'access_request',
    });
    const promoted = { ...membership, roleId: 'rol_builtin_admin', updatedAt: later };
    expect(memberRoleChanged(membership, promoted, 'usr_ada')).toEqual([
      {
        type: 'member.role_changed',
        data: {
          ...member,
          roleId: 'rol_builtin_admin',
          previousRoleId: 'rol_builtin_member',
          actorAccountId: 'usr_ada',
        },
        occurredAt: later,
      },
    ]);
    expect(memberRoleChanged(membership, { ...membership }, 'usr_ada')).toEqual([]);
    // No member acts when an admin deletes the account.
    const removed = memberRemoved(membership, null, later);
    expect(removed).toEqual({
      type: 'member.removed',
      data: { ...member, actorAccountId: null },
      occurredAt: later,
    });

    const organization = Organization.create({
      id: 'org_1',
      name: 'Acme',
      createdBy: 'usr_ada',
      now,
    });
    expect(organizationDeleted(organization.toState())).toEqual([]);
    organization.delete('usr_ada', later);
    const deleted = organizationDeleted(organization.toState());
    expect(deleted).toEqual([
      {
        type: 'organization.deleted',
        data: { organizationId: 'org_1', actorAccountId: 'usr_ada' },
        occurredAt: later,
      },
    ]);

    // An invitation sent stays in the activity; a deleted organization is only sent outside.
    const invitation = invitationSent(
      Invitation.issue({
        id: 'inv_1',
        organizationId: 'org_1',
        email: 'bob@example.com',
        roleId: 'rol_builtin_member',
        tokenHash: 'hash',
        invitedBy: 'usr_ada',
        now,
      }).toState(),
    );
    expect([removed, ...deleted, invitation].map(isOutboundEvent)).toEqual([true, true, false]);
    expect(activityEntryOf(invitation)?.type).toBe('invitation.sent');
    expect(activityEntryOf(deleted[0]!)).toBeNull();
    expect(JSON.stringify([removed, deleted, invitation])).not.toContain('@');
  });
});
