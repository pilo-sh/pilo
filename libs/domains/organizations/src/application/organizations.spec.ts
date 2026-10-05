import { describe, expect, it } from 'vitest';
import {
  AccessPendingError,
  LastOwnerError,
  OrganizationNotFoundError,
  OwnerRequiredError,
  PermissionDeniedError,
  PersonNotAuthenticatedError,
  RoleInUseError,
  RoleNameTakenError,
  RoleProtectedError,
} from '../domain/errors.js';
import { Membership } from '../domain/membership.js';
import { Organization } from '../domain/organization.js';
import { BUILT_IN_ROLE_IDS } from '../domain/organizations.constants.js';
import { ChangeMemberRole } from './change-member-role.js';
import { CreateOrganization } from './create-organization.js';
import { CreateRole } from './create-role.js';
import { DeleteOrganization } from './delete-organization.js';
import { DeleteRole } from './delete-role.js';
import { ListMembers } from './list-members.js';
import { ListMyOrganizations } from './list-my-organizations.js';
import { OrganizationAccess } from './organization-access.js';
import { RemoveMember } from './remove-member.js';
import { RenameOrganization } from './rename-organization.js';
import {
  InMemoryMemberships,
  InMemoryOrganizations,
  InMemoryOrganizationSettings,
  InMemoryPeople,
  InMemoryRoles,
} from './testing.js';

const now = new Date('2026-10-05T10:00:00Z');
const clock = () => now;

function setup() {
  const people = new InMemoryPeople();
  people.add('ada', { accountId: 'usr_ada', firstName: 'Ada', hasAccess: true });
  people.add('bob', { accountId: 'usr_bob', firstName: 'Bob', hasAccess: true });
  people.add('eve', { accountId: 'usr_eve', firstName: 'Eve', hasAccess: true });
  people.add('wait', { accountId: 'usr_wait', firstName: 'Wait', hasAccess: false });
  const memberships = new InMemoryMemberships();
  const roles = new InMemoryRoles(now, memberships);
  const organizations = new InMemoryOrganizations(memberships, roles);
  const settings = new InMemoryOrganizationSettings();
  const access = new OrganizationAccess(people, organizations);
  return {
    people,
    memberships,
    roles,
    organizations,
    settings,
    list: new ListMyOrganizations(access, organizations, settings, clock),
    create: new CreateOrganization(access, organizations, clock),
    rename: new RenameOrganization(access, organizations, clock),
    remove: new DeleteOrganization(access, organizations, clock),
    members: new ListMembers(access, memberships, roles, people),
    changeRole: new ChangeMemberRole(access, memberships, roles, people, clock),
    removeMember: new RemoveMember(access, memberships),
  };
}

// Ada owns an organization where Bob has `roleId`.
async function withTeam(
  context: ReturnType<typeof setup>,
  roleId: string = BUILT_IN_ROLE_IDS.member,
) {
  const { organization, membership } = await context.create.execute({
    sessionToken: 'ada',
    name: 'Acme',
  });
  const bob = { ...membership.toState(), id: 'mem_bob', accountId: 'usr_bob', roleId };
  context.memberships.rows.set(bob.id, bob);
  return { organizationId: organization.id, adaMembershipId: membership.id };
}

describe('ListMyOrganizations', () => {
  it('creates the first organization once, named from the settings', async () => {
    const { list, settings } = setup();
    settings.state.defaultOrganizationName = 'Espace de {firstName}';
    const [first] = await list.execute({ sessionToken: 'ada' });
    expect(first?.organization.toState().name).toBe('Espace de Ada');
    expect(first?.role.isOwner).toBe(true);
    expect(await list.execute({ sessionToken: 'ada' })).toHaveLength(1);
  });

  it('returns the organization a concurrent first visit created', async () => {
    const { list, organizations } = setup();
    organizations.concurrentAutoCreation = {
      organization: Organization.create({
        id: 'org_other',
        name: 'Other',
        createdBy: 'usr_ada',
        now,
      }),
      owner: Membership.create({
        id: 'mem_other',
        organizationId: 'org_other',
        accountId: 'usr_ada',
        roleId: BUILT_IN_ROLE_IDS.owner,
        now,
      }),
    };
    const listed = await list.execute({ sessionToken: 'ada' });
    expect(listed.map((access) => access.organization.id)).toEqual(['org_other']);
  });

  it('does not recreate an organization the person left', async () => {
    const context = setup();
    const [first] = await context.list.execute({ sessionToken: 'ada' });
    context.memberships.rows.clear();
    expect(first).toBeDefined();
    expect(await context.list.execute({ sessionToken: 'ada' })).toEqual([]);
  });

  it('creates nothing when the instance disables it', async () => {
    const { list, settings } = setup();
    settings.state.autoCreateOrganization = false;
    expect(await list.execute({ sessionToken: 'ada' })).toEqual([]);
  });

  it('refuses invalid sessions and people on the waitlist', async () => {
    const { list } = setup();
    await expect(list.execute({ sessionToken: 'nope' })).rejects.toThrow(
      PersonNotAuthenticatedError,
    );
    await expect(list.execute({ sessionToken: 'wait' })).rejects.toThrow(AccessPendingError);
  });
});

describe('organization management', () => {
  it('hides organizations from non-members and checks permissions', async () => {
    const context = setup();
    const { organizationId } = await withTeam(context);
    await expect(
      context.rename.execute({ sessionToken: 'eve', organizationId, name: 'Mine' }),
    ).rejects.toThrow(OrganizationNotFoundError);
    await expect(
      context.rename.execute({ sessionToken: 'bob', organizationId, name: 'Mine' }),
    ).rejects.toThrow(PermissionDeniedError);
    const renamed = await context.rename.execute({
      sessionToken: 'ada',
      organizationId,
      name: 'Acme Inc',
    });
    expect(renamed.organization.toState().name).toBe('Acme Inc');
  });

  it('deletes logically', async () => {
    const context = setup();
    const { organizationId } = await withTeam(context);
    await context.remove.execute({ sessionToken: 'ada', organizationId });
    expect(context.organizations.rows.get(organizationId)).toMatchObject({ deletedBy: 'usr_ada' });
    await expect(context.members.execute({ sessionToken: 'ada', organizationId })).rejects.toThrow(
      OrganizationNotFoundError,
    );
  });

  it('lists members with their profile and role', async () => {
    const context = setup();
    const { organizationId } = await withTeam(context);
    const members = await context.members.execute({ sessionToken: 'bob', organizationId });
    expect(members.map((member) => [member.profile?.firstName, member.role.id])).toEqual([
      ['Ada', BUILT_IN_ROLE_IDS.owner],
      ['Bob', BUILT_IN_ROLE_IDS.member],
    ]);
  });
});

describe('member roles', () => {
  it('lets admins change roles but keeps the owner role to owners', async () => {
    const context = setup();
    const { organizationId, adaMembershipId } = await withTeam(context, BUILT_IN_ROLE_IDS.admin);
    context.memberships.rows.set('mem_eve', {
      ...context.memberships.rows.get('mem_bob')!,
      id: 'mem_eve',
      accountId: 'usr_eve',
      roleId: BUILT_IN_ROLE_IDS.member,
    });
    const changed = await context.changeRole.execute({
      sessionToken: 'bob',
      organizationId,
      membershipId: 'mem_eve',
      roleId: BUILT_IN_ROLE_IDS.admin,
    });
    expect(changed.role.id).toBe(BUILT_IN_ROLE_IDS.admin);
    await expect(
      context.changeRole.execute({
        sessionToken: 'bob',
        organizationId,
        membershipId: 'mem_eve',
        roleId: BUILT_IN_ROLE_IDS.owner,
      }),
    ).rejects.toThrow(OwnerRequiredError);
    await expect(
      context.changeRole.execute({
        sessionToken: 'bob',
        organizationId,
        membershipId: adaMembershipId,
        roleId: BUILT_IN_ROLE_IDS.member,
      }),
    ).rejects.toThrow(OwnerRequiredError);
  });

  it('keeps at least one owner', async () => {
    const context = setup();
    const { organizationId, adaMembershipId } = await withTeam(context);
    await expect(
      context.changeRole.execute({
        sessionToken: 'ada',
        organizationId,
        membershipId: adaMembershipId,
        roleId: BUILT_IN_ROLE_IDS.member,
      }),
    ).rejects.toThrow(LastOwnerError);
    await expect(
      context.removeMember.execute({
        sessionToken: 'ada',
        organizationId,
        membershipId: adaMembershipId,
      }),
    ).rejects.toThrow(LastOwnerError);
    await context.changeRole.execute({
      sessionToken: 'ada',
      organizationId,
      membershipId: 'mem_bob',
      roleId: BUILT_IN_ROLE_IDS.owner,
    });
    await context.removeMember.execute({
      sessionToken: 'ada',
      organizationId,
      membershipId: adaMembershipId,
    });
    expect(context.memberships.rows.has(adaMembershipId)).toBe(false);
  });

  it('lets anyone leave but only managers remove others', async () => {
    const context = setup();
    const { organizationId, adaMembershipId } = await withTeam(context);
    await expect(
      context.removeMember.execute({
        sessionToken: 'bob',
        organizationId,
        membershipId: adaMembershipId,
      }),
    ).rejects.toThrow(PermissionDeniedError);
    await context.removeMember.execute({
      sessionToken: 'bob',
      organizationId,
      membershipId: 'mem_bob',
    });
    expect(context.memberships.rows.has('mem_bob')).toBe(false);
  });
});

describe('admin roles', () => {
  it('creates custom roles with unique names per scope', async () => {
    const { roles } = setup();
    const create = new CreateRole(roles, clock);
    const role = await create.execute({
      name: 'Client',
      scope: 'project',
      permissions: ['project.view'],
    });
    expect(role.toState().key).toBeNull();
    await expect(
      create.execute({ name: 'Client', scope: 'project', permissions: [] }),
    ).rejects.toThrow(RoleNameTakenError);
    await create.execute({ name: 'Client', scope: 'organization', permissions: [] });
  });

  it('refuses to delete built-in or assigned roles', async () => {
    const context = setup();
    const deleteRole = new DeleteRole(context.roles);
    await expect(deleteRole.execute({ roleId: BUILT_IN_ROLE_IDS.viewer })).rejects.toThrow(
      RoleProtectedError,
    );
    const custom = await new CreateRole(context.roles, clock).execute({
      name: 'Billing',
      scope: 'organization',
      permissions: ['billing.manage'],
    });
    await withTeam(context, custom.id);
    await expect(deleteRole.execute({ roleId: custom.id })).rejects.toThrow(RoleInUseError);
  });
});
