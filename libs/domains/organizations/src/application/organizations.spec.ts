import { generateId } from '@pilo/ids';
import { ImageFormatUnsupportedError } from '@pilo/images';
import { describe, expect, it } from 'vitest';
import {
  AccessPendingError,
  OrganizationLogoNotFoundError,
  LastOwnerError,
  MembershipNotFoundError,
  OrganizationAlreadyTeamError,
  OrganizationConversionRequiredError,
  OrganizationKindDisabledError,
  OrganizationsInvalidError,
  PersonalOrganizationExistsError,
  OrganizationHasActiveSubscriptionsError,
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
import {
  ACTIVITY_ID_PREFIX,
  BUILT_IN_ROLE_IDS,
  ORGANIZATION_ID_PREFIX,
} from '../domain/organizations.constants.js';
import { ChangeMemberRole } from './change-member-role.js';
import { ConvertOrganizationToTeam } from './convert-organization-to-team.js';
import { CreateOrganization } from './create-organization.js';
import { CreateRole } from './create-role.js';
import { AdminDeleteOrganization, DeleteOrganization } from './delete-organization.js';
import { DeleteRole } from './delete-role.js';
import { ListAdminRoles } from './list-admin-roles.js';
import { ListMembers } from './list-members.js';
import { ListMyOrganizations } from './list-my-organizations.js';
import { GetAdminOrganization } from './get-admin-organization.js';
import { ListAdminMembers } from './list-admin-members.js';
import { ListOrganizationActivity } from './list-organization-activity.js';
import { ListOrganizations } from './list-organizations.js';
import { OrganizationAccess } from './organization-access.js';
import { RemoveMember } from './remove-member.js';
import { AdminMembers } from './admin-members.js';
import { AdminUpdateOrganization, RenameOrganization } from './rename-organization.js';
import { OrganizationLogos } from './organization-logos.js';
import { AdminChangeOrganizationLogo, ChangeOrganizationLogo } from './change-organization-logo.js';
import {
  InMemoryMemberships,
  InMemoryOrganizations,
  InMemoryOrganizationSettings,
  InMemoryPeople,
  InMemoryRoles,
  InMemoryCommerce,
  FakeProjectRoleMembers,
  InMemoryActivity,
  InMemoryOrganizationLogos,
} from './testing.js';

// The first page of a list, as the API asks it by default.
const FIRST_PAGE = { limit: 100 };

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
  const commerce = new InMemoryCommerce();
  const logoStore = new InMemoryOrganizationLogos();
  const logos = new OrganizationLogos(logoStore, organizations, clock);
  return {
    logoStore,
    logos,
    changeLogo: new ChangeOrganizationLogo(access, logos),
    adminLogo: new AdminChangeOrganizationLogo(organizations, logos),
    people,
    memberships,
    roles,
    organizations,
    settings,
    list: new ListMyOrganizations(access, organizations, settings, clock),
    create: new CreateOrganization(access, organizations, settings, clock),
    convert: new ConvertOrganizationToTeam(access, organizations, settings, clock),
    rename: new RenameOrganization(access, organizations, logos, clock),
    adminUpdate: new AdminUpdateOrganization(organizations, logos, clock),
    remove: new DeleteOrganization(access, organizations, commerce, clock),
    adminRemove: new AdminDeleteOrganization(organizations, commerce, clock),
    members: new ListMembers(access, memberships, roles, people),
    changeRole: new ChangeMemberRole(access, memberships, roles, people, clock),
    removeMember: new RemoveMember(access, memberships),
    adminMembers: new AdminMembers(organizations, memberships, roles, clock),
    commerce,
    listAll: new ListOrganizations(organizations, people, commerce),
    detail: new GetAdminOrganization(
      new ListOrganizations(organizations, people, commerce),
      memberships,
      roles,
      commerce,
    ),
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
    const [first] = (await list.execute({ sessionToken: 'ada', page: FIRST_PAGE })).items;
    expect(first?.organization.toState().name).toBe('Espace de Ada');
    expect(first?.role.isOwner).toBe(true);
    expect((await list.execute({ sessionToken: 'ada', page: FIRST_PAGE })).items).toHaveLength(1);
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
    const listed = (await list.execute({ sessionToken: 'ada', page: FIRST_PAGE })).items;
    expect(listed.map((access) => access.organization.id)).toEqual(['org_other']);
  });

  it('does not recreate an organization the person left', async () => {
    const context = setup();
    const [first] = (await context.list.execute({ sessionToken: 'ada', page: FIRST_PAGE })).items;
    context.memberships.rows.clear();
    expect(first).toBeDefined();
    expect((await context.list.execute({ sessionToken: 'ada', page: FIRST_PAGE })).items).toEqual(
      [],
    );
  });

  it('creates nothing when the instance disables it', async () => {
    const { list, settings } = setup();
    settings.state.autoCreateOrganization = false;
    expect((await list.execute({ sessionToken: 'ada', page: FIRST_PAGE })).items).toEqual([]);
  });

  it('refuses invalid sessions and people on the waitlist', async () => {
    const { list } = setup();
    await expect(list.execute({ sessionToken: 'nope', page: FIRST_PAGE })).rejects.toThrow(
      PersonNotAuthenticatedError,
    );
    await expect(list.execute({ sessionToken: 'wait', page: FIRST_PAGE })).rejects.toThrow(
      AccessPendingError,
    );
  });
});

describe('personal and team organizations', () => {
  it('keeps one unnamed PERSONAL organization per account, when the instance enables it', async () => {
    const { create, settings } = setup();
    await expect(create.execute({ sessionToken: 'ada', kind: 'PERSONAL' })).rejects.toThrow(
      new OrganizationKindDisabledError('PERSONAL'),
    );
    settings.state.personalOrganizationEnabled = true;
    const personal = await create.execute({ sessionToken: 'ada', kind: 'PERSONAL' });
    expect(personal.organization.toState()).toMatchObject({ kind: 'PERSONAL', name: null });
    expect(personal.role.isOwner).toBe(true);
    await expect(create.execute({ sessionToken: 'ada', kind: 'PERSONAL' })).rejects.toThrow(
      PersonalOrganizationExistsError,
    );
    await expect(
      create.execute({ sessionToken: 'bob', kind: 'PERSONAL', name: 'Bob' }),
    ).rejects.toThrow(OrganizationsInvalidError);
    // A team is named; teams can be turned off.
    await expect(create.execute({ sessionToken: 'bob' })).rejects.toThrow(
      OrganizationsInvalidError,
    );
    settings.state.teamOrganizationsEnabled = false;
    await expect(create.execute({ sessionToken: 'bob', name: 'Acme' })).rejects.toThrow(
      new OrganizationKindDisabledError('TEAM'),
    );
  });

  it('converts PERSONAL to TEAM explicitly, once, keeping the same organization', async () => {
    const { create, convert, rename, settings, organizations } = setup();
    settings.state.personalOrganizationEnabled = true;
    const personal = await create.execute({ sessionToken: 'ada', kind: 'PERSONAL' });
    const organizationId = personal.organization.id;
    const input = { sessionToken: 'ada', organizationId };
    // A personal organization has no name to change.
    await expect(rename.execute({ ...input, name: 'Acme' })).rejects.toThrow(
      OrganizationConversionRequiredError,
    );
    await expect(convert.execute({ ...input, sessionToken: 'bob', name: 'Acme' })).rejects.toThrow(
      OrganizationNotFoundError,
    );
    settings.state.teamOrganizationsEnabled = false;
    await expect(convert.execute({ ...input, name: 'Acme' })).rejects.toThrow(
      new OrganizationKindDisabledError('TEAM'),
    );
    settings.state.teamOrganizationsEnabled = true;
    const team = await convert.execute({ ...input, name: '  Acme ' });
    expect(team.organization.toState()).toMatchObject({
      id: organizationId,
      kind: 'TEAM',
      name: 'Acme',
      createdBy: 'usr_ada',
    });
    expect(organizations.rows.get(organizationId)?.kind).toBe('TEAM');
    // One-way.
    await expect(convert.execute({ ...input, name: 'Again' })).rejects.toThrow(
      OrganizationAlreadyTeamError,
    );
    // The account may have a PERSONAL organization again.
    await expect(create.execute({ sessionToken: 'ada', kind: 'PERSONAL' })).resolves.toBeDefined();
  });

  it('ensures a PERSONAL organization while enabled, after conversion or deletion too', async () => {
    const context = setup();
    context.settings.state.autoCreateOrganization = false;
    context.settings.state.personalOrganizationEnabled = true;
    context.settings.state.ensurePersonalOrganization = true;
    // Bob already belongs to a team: he gets his personal space too.
    await withTeam(context);
    const bob = (await context.list.execute({ sessionToken: 'bob', page: FIRST_PAGE })).items;
    // Created at the same instant: the id decides which comes first.
    expect(bob.map((access) => access.organization.kind).toSorted()).toEqual(['PERSONAL', 'TEAM']);
    const [personal] = (await context.list.execute({ sessionToken: 'eve', page: FIRST_PAGE }))
      .items;
    expect(personal?.organization.toState()).toMatchObject({ kind: 'PERSONAL', name: null });
    expect(
      (await context.list.execute({ sessionToken: 'eve', page: FIRST_PAGE })).items,
    ).toHaveLength(1);
    // Converted: a new personal space appears; the team keeps everything.
    await context.convert.execute({
      sessionToken: 'eve',
      organizationId: personal!.organization.id,
      name: 'Eve & co',
    });
    const after = (await context.list.execute({ sessionToken: 'eve', page: FIRST_PAGE })).items;
    // Both joined at the same instant: the id decides which comes first.
    expect(
      after
        .map((access) => [
          access.organization.id === personal!.organization.id,
          access.organization.kind,
        ])
        .toSorted((left, right) => Number(right[0]) - Number(left[0])),
    ).toEqual([
      [true, 'TEAM'],
      [false, 'PERSONAL'],
    ]);
    // Deleting it resets the personal space: a new empty one is available.
    const reset = after.find((access) => access.organization.isPersonal)!.organization.id;
    await context.remove.execute({ sessionToken: 'eve', organizationId: reset });
    const again = (await context.list.execute({ sessionToken: 'eve', page: FIRST_PAGE })).items;
    expect(again).toHaveLength(2);
    const fresh = again.filter((access) => access.organization.isPersonal);
    expect(fresh).toHaveLength(1);
    expect(fresh[0]?.organization.id).not.toBe(reset);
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

  it('lets the admin rename an organization, with the same rules (#521)', async () => {
    const context = setup();
    const { organizationId } = await withTeam(context);
    await context.adminUpdate.execute({ organizationId, name: 'Acme Corp' });
    expect(context.organizations.rows.get(organizationId)).toMatchObject({ name: 'Acme Corp' });
    await context.adminUpdate.execute({
      organizationId,
      logoUrl: 'https://cdn.example.com/acme.png',
    });
    expect(context.organizations.rows.get(organizationId)).toMatchObject({
      name: 'Acme Corp',
      logoUrl: 'https://cdn.example.com/acme.png',
    });
    await expect(
      context.adminUpdate.execute({ organizationId: 'org_unknown', name: 'X' }),
    ).rejects.toBeInstanceOf(OrganizationNotFoundError);
  });

  it('deletes logically', async () => {
    const context = setup();
    const { organizationId } = await withTeam(context);
    await context.remove.execute({ sessionToken: 'ada', organizationId });
    expect(context.organizations.rows.get(organizationId)).toMatchObject({ deletedBy: 'usr_ada' });
    // Reported once, with who deleted it (ADR-018 § 2).
    expect(context.organizations.reported).toMatchObject([
      { type: 'organization.deleted', data: { organizationId, actorAccountId: 'usr_ada' } },
    ]);
    await expect(
      context.members.execute({ sessionToken: 'ada', organizationId, page: FIRST_PAGE }),
    ).rejects.toThrow(OrganizationNotFoundError);
  });

  it('refuses to delete an organization that pays, for its owner and for the admin (#512)', async () => {
    const context = setup();
    const { organizationId } = await withTeam(context);
    for (const status of ['SUBSCRIBED', 'AT_RISK'] as const) {
      context.commerce.rows.set(organizationId, { status, primaryProduct: null, mrr: [] });
      await expect(
        context.remove.execute({ sessionToken: 'ada', organizationId }),
      ).rejects.toBeInstanceOf(OrganizationHasActiveSubscriptionsError);
      await expect(context.adminRemove.execute(organizationId)).rejects.toBeInstanceOf(
        OrganizationHasActiveSubscriptionsError,
      );
    }
    expect(context.organizations.rows.get(organizationId)).toMatchObject({ deletedAt: null });
    expect(context.organizations.reported).toEqual([]);
  });

  it('lets the admin delete an organization, with no member as actor (#512)', async () => {
    const context = setup();
    const { organizationId } = await withTeam(context);
    context.commerce.rows.set(organizationId, { status: 'FREE', primaryProduct: null, mrr: [] });
    await context.adminRemove.execute(organizationId);
    expect(context.organizations.rows.get(organizationId)).toMatchObject({
      deletedAt: now,
      deletedBy: null,
    });
    expect(context.organizations.reported).toMatchObject([
      { type: 'organization.deleted', data: { organizationId, actorAccountId: null } },
    ]);
    // Already deleted, or never existed: not found.
    await expect(context.adminRemove.execute(organizationId)).rejects.toBeInstanceOf(
      OrganizationNotFoundError,
    );
  });

  it('lists members with their profile and role', async () => {
    const context = setup();
    const { organizationId } = await withTeam(context);
    const members = (
      await context.members.execute({ sessionToken: 'bob', organizationId, page: FIRST_PAGE })
    ).items;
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
    // Reported with who changed it; the refused changes below report nothing.
    const reported = [
      {
        type: 'member.role_changed',
        data: {
          membershipId: 'mem_eve',
          accountId: 'usr_eve',
          roleId: BUILT_IN_ROLE_IDS.admin,
          previousRoleId: BUILT_IN_ROLE_IDS.member,
          actorAccountId: 'usr_bob',
        },
      },
    ];
    expect(context.memberships.reported).toMatchObject(reported);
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
    expect(context.memberships.reported).toHaveLength(reported.length);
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
    expect(context.memberships.reported).toEqual([]);
    await context.removeMember.execute({
      sessionToken: 'bob',
      organizationId,
      membershipId: 'mem_bob',
    });
    expect(context.memberships.rows.has('mem_bob')).toBe(false);
    // Whoever leaves is the actor of their own removal.
    expect(context.memberships.reported).toMatchObject([
      {
        type: 'member.removed',
        data: { organizationId, accountId: 'usr_bob', actorAccountId: 'usr_bob' },
      },
    ]);
  });
});

describe('admin member management (#531)', () => {
  it('changes a role and removes a member, keeping an owner, with no actor', async () => {
    const context = setup();
    const { organizationId, adaMembershipId } = await withTeam(context);
    await context.adminMembers.changeRole({
      organizationId,
      membershipId: 'mem_bob',
      roleId: BUILT_IN_ROLE_IDS.admin,
    });
    expect(context.memberships.rows.get('mem_bob')?.roleId).toBe(BUILT_IN_ROLE_IDS.admin);
    expect(context.memberships.reported.at(-1)).toMatchObject({
      type: 'member.role_changed',
      data: { actorAccountId: null },
    });
    await expect(
      context.adminMembers.changeRole({
        organizationId,
        membershipId: adaMembershipId,
        roleId: BUILT_IN_ROLE_IDS.member,
      }),
    ).rejects.toBeInstanceOf(LastOwnerError);
    await expect(
      context.adminMembers.remove({ organizationId, membershipId: adaMembershipId }),
    ).rejects.toBeInstanceOf(LastOwnerError);
    await context.adminMembers.remove({ organizationId, membershipId: 'mem_bob' });
    expect(context.memberships.rows.has('mem_bob')).toBe(false);
    await expect(
      context.adminMembers.remove({ organizationId: 'org_unknown', membershipId: 'mem_bob' }),
    ).rejects.toBeInstanceOf(OrganizationNotFoundError);
  });

  it('transfers the ownership in one change', async () => {
    const context = setup();
    const { organizationId, adaMembershipId } = await withTeam(context);
    await expect(
      context.adminMembers.transferOwnership({
        organizationId,
        membershipId: 'mem_bob',
        previousOwnerRoleId: BUILT_IN_ROLE_IDS.owner,
      }),
    ).rejects.toBeInstanceOf(OrganizationsInvalidError);
    await context.adminMembers.transferOwnership({
      organizationId,
      membershipId: 'mem_bob',
      previousOwnerRoleId: BUILT_IN_ROLE_IDS.admin,
    });
    expect(context.memberships.rows.get('mem_bob')?.roleId).toBe(BUILT_IN_ROLE_IDS.owner);
    expect(context.memberships.rows.get(adaMembershipId)?.roleId).toBe(BUILT_IN_ROLE_IDS.admin);
    await expect(
      context.adminMembers.transferOwnership({
        organizationId,
        membershipId: 'mem_nobody',
        previousOwnerRoleId: BUILT_IN_ROLE_IDS.admin,
      }),
    ).rejects.toBeInstanceOf(MembershipNotFoundError);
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

  it('counts the members holding each role for the admin (#219)', async () => {
    const context = setup();
    await withTeam(context);
    const projectMembers = new FakeProjectRoleMembers();
    projectMembers.counts.set(BUILT_IN_ROLE_IDS.editor, 3);
    // A count under an organization role's id never shows on it: organization roles count
    // organization members.
    projectMembers.counts.set(BUILT_IN_ROLE_IDS.member, 9);
    const list = new ListAdminRoles(context.roles, projectMembers);
    const counts = (views: Awaited<ReturnType<typeof list.execute>>) =>
      Object.fromEntries(views.map((view) => [view.role.id, view.memberCount]));
    expect(counts(await list.execute())).toEqual({
      [BUILT_IN_ROLE_IDS.owner]: 1,
      [BUILT_IN_ROLE_IDS.admin]: 0,
      [BUILT_IN_ROLE_IDS.member]: 1,
      [BUILT_IN_ROLE_IDS.editor]: 3,
      [BUILT_IN_ROLE_IDS.viewer]: 0,
    });
    expect(Object.keys(counts(await list.execute({ scope: 'project' })))).toEqual([
      BUILT_IN_ROLE_IDS.editor,
      BUILT_IN_ROLE_IDS.viewer,
    ]);
  });
});

// Ada owns Acme and Lumen Books, Bob owns Northwind, created a second apart in that order.
async function threeOrganizations(context: ReturnType<typeof setup>) {
  const ids: string[] = [];
  for (const [index, [accountId, name]] of (
    [
      ['usr_ada', 'Acme'],
      ['usr_bob', 'Northwind'],
      ['usr_ada', 'Lumen Books'],
    ] as const
  ).entries()) {
    const id = generateId(ORGANIZATION_ID_PREFIX, now.getTime() + index * 1000);
    await context.organizations.create(
      Organization.create({ id, name, createdBy: accountId, now }),
      Membership.create({
        id: `mem_${index}`,
        organizationId: id,
        accountId,
        roleId: BUILT_IN_ROLE_IDS.owner,
        now,
      }),
    );
    ids.push(id);
  }
  return ids;
}

// A paid subscription with this MRR (#532).
const paying = (amount: number, currency = 'EUR') => ({
  status: 'SUBSCRIBED' as const,
  primaryProduct: { key: 'PRO', name: 'Pro' },
  mrr: [{ currency, amount }],
});

describe('ListOrganizations', () => {
  it('sorts by MRR in one currency, and exports what the filters keep (#532)', async () => {
    const context = setup();
    const [acme, northwind, lumen] = await threeOrganizations(context);
    context.commerce.rows.set(acme ?? '', paying(2900));
    context.commerce.rows.set(northwind ?? '', paying(9900));
    context.commerce.rows.set(lumen ?? '', paying(500, 'USD'));
    const ranked = await context.listAll.execute({ sort: 'mrr', currency: 'EUR', limit: 10 });
    expect(ranked.items.map((item) => item.organization.id)).toEqual([northwind, acme]);
    expect(ranked.next).toBeNull();
    const named = await context.listAll.execute({ sort: 'mrr', currency: 'EUR', query: 'acme' });
    expect(named.items.map((item) => item.organization.id)).toEqual([acme]);
    const all = await context.listAll.export({});
    expect(all.map((item) => item.organization.id)).toEqual([lumen, northwind, acme]);
    expect(all[1]?.commerce.mrr).toEqual([{ currency: 'EUR', amount: 9900 }]);
  });

  it('lists every organization newest first, with its owner and member count', async () => {
    const context = setup();
    const [acme, northwind, lumen] = await threeOrganizations(context);
    const page = await context.listAll.execute({});
    expect(page.items.map((item) => item.organization.id)).toEqual([lumen, northwind, acme]);
    expect(page.items[1]?.owner).toEqual({ accountId: 'usr_bob', email: 'usr_bob@example.com' });
    expect(page.items[1]?.memberCount).toBe(1);
    expect(page.next).toBeNull();
  });

  it('pages with the last id of the previous page', async () => {
    const context = setup();
    const [acme, northwind, lumen] = await threeOrganizations(context);
    const first = await context.listAll.execute({ limit: 2 });
    expect(first.items.map((item) => item.organization.id)).toEqual([lumen, northwind]);
    expect(first.next).toBe(northwind);
    const second = await context.listAll.execute({ limit: 2, before: first.next ?? undefined });
    expect(second.items.map((item) => item.organization.id)).toEqual([acme]);
    expect(second.next).toBeNull();
  });

  it('finds organizations by id, owner email or part of the name', async () => {
    const context = setup();
    const [acme, northwind, lumen] = await threeOrganizations(context);
    const ids = async (query: string) =>
      (await context.listAll.execute({ query })).items.map((item) => item.organization.id);
    expect(await ids(northwind ?? '')).toEqual([northwind]);
    expect(await ids('usr_ada@example.com')).toEqual([lumen, acme]);
    expect(await ids('  books ')).toEqual([lumen]);
    expect(await ids('nobody@example.com')).toEqual([]);
  });

  it('leaves deleted organizations out', async () => {
    const context = setup();
    const [acme] = await threeOrganizations(context);
    await context.remove.execute({ sessionToken: 'ada', organizationId: acme ?? '' });
    const page = await context.listAll.execute({});
    expect(page.items.map((item) => item.organization.id)).not.toContain(acme);
  });

  it('gives each organization its commercial state, free when billing knows nothing of it', async () => {
    const context = setup();
    const [acme, northwind] = await threeOrganizations(context);
    const pro = {
      status: 'SUBSCRIBED' as const,
      primaryProduct: { key: 'PRO', name: 'Pro' },
      mrr: [{ currency: 'EUR', amount: 2900 }],
    };
    context.commerce.rows.set(acme ?? '', pro);
    const page = await context.listAll.execute({});
    expect(page.items.find((item) => item.organization.id === acme)?.commerce).toEqual(pro);
    expect(page.items.find((item) => item.organization.id === northwind)?.commerce).toEqual({
      status: 'FREE',
      primaryProduct: null,
      mrr: [],
    });
  });

  it('keeps the organizations of one commercial status', async () => {
    const context = setup();
    const [acme, northwind, lumen] = await threeOrganizations(context);
    context.commerce.rows.set(acme ?? '', { status: 'SUBSCRIBED', primaryProduct: null, mrr: [] });
    context.commerce.rows.set(northwind ?? '', {
      status: 'AT_RISK',
      primaryProduct: null,
      mrr: [],
    });
    const ids = async (commerce: 'SUBSCRIBED' | 'AT_RISK' | 'FREE') =>
      (await context.listAll.execute({ commerce })).items.map((item) => item.organization.id);
    expect(await ids('SUBSCRIBED')).toEqual([acme]);
    expect(await ids('AT_RISK')).toEqual([northwind]);
    expect(await ids('FREE')).toEqual([lumen]);
    expect(
      (await context.listAll.execute({ commerce: 'FREE', query: 'usr_ada@example.com' })).items.map(
        (item) => item.organization.id,
      ),
    ).toEqual([lumen]);
  });
});

describe('GetAdminOrganization', () => {
  it('gives the list item with members by role and the revenue collected', async () => {
    const context = setup();
    const { organizationId } = await withTeam(context);
    context.commerce.revenue.set(organizationId, [{ currency: 'EUR', amount: 8700, payments: 3 }]);
    const detail = await context.detail.execute(organizationId);
    expect(detail.organization.id).toBe(organizationId);
    expect(detail.owner).toEqual({ accountId: 'usr_ada', email: 'usr_ada@example.com' });
    expect(detail.memberCount).toBe(2);
    expect(detail.commerce).toEqual({ status: 'FREE', primaryProduct: null, mrr: [] });
    expect(detail.membersByRole).toEqual([
      { roleId: BUILT_IN_ROLE_IDS.owner, name: 'Owner', count: 1 },
      { roleId: BUILT_IN_ROLE_IDS.member, name: 'Member', count: 1 },
    ]);
    expect(detail.revenue).toEqual([{ currency: 'EUR', amount: 8700, payments: 3 }]);
  });

  it('does not find an unknown or deleted organization', async () => {
    const context = setup();
    const [acme] = await threeOrganizations(context);
    await context.remove.execute({ sessionToken: 'ada', organizationId: acme ?? '' });
    await expect(context.detail.execute(acme ?? '')).rejects.toBeInstanceOf(
      OrganizationNotFoundError,
    );
    await expect(
      context.detail.execute(generateId(ORGANIZATION_ID_PREFIX, now.getTime())),
    ).rejects.toBeInstanceOf(OrganizationNotFoundError);
  });
});

// An activity entry of `organizationId`, `minute` minutes after now.
function entry(organizationId: string, minute: number, category: 'sales' = 'sales') {
  const occurredAt = new Date(now.getTime() + minute * 60_000);
  return {
    id: generateId(ACTIVITY_ID_PREFIX, occurredAt.getTime()),
    organizationId,
    category,
    type: 'subscription.renewed' as const,
    data: { organizationId, subscriptionId: `sub_${minute}` },
    occurredAt,
  };
}

describe('ListOrganizationActivity', () => {
  it('pages the activity of one organization, newest first', async () => {
    const context = setup();
    const { organizationId } = await withTeam(context);
    const activity = new InMemoryActivity();
    activity.entries.push(
      entry(organizationId, 1),
      entry(organizationId, 2),
      entry(organizationId, 3),
      entry('org_other', 4),
    );
    const list = new ListOrganizationActivity(context.listAll, activity);

    const first = await list.execute({ organizationId, limit: 2 });
    expect(first.items.map((item) => item.data['subscriptionId'])).toEqual(['sub_3', 'sub_2']);
    expect(first.nextCursor).toBe(first.items[1]?.id);

    const second = await list.execute({ organizationId, limit: 2, before: first.nextCursor! });
    expect(second.items.map((item) => item.data['subscriptionId'])).toEqual(['sub_1']);
    expect(second.nextCursor).toBeNull();

    const sales = await list.execute({ organizationId, limit: 10, categories: ['sales'] });
    expect(sales.items).toHaveLength(3);
  });

  it('does not find an unknown organization', async () => {
    const context = setup();
    const list = new ListOrganizationActivity(context.listAll, new InMemoryActivity());
    await expect(
      list.execute({ organizationId: generateId(ORGANIZATION_ID_PREFIX, now.getTime()), limit: 5 }),
    ).rejects.toBeInstanceOf(OrganizationNotFoundError);
  });
});

describe('ListAdminMembers', () => {
  it('pages the members of one organization, oldest first, with their e-mail', async () => {
    const context = setup();
    const { organizationId, adaMembershipId } = await withTeam(context);
    // A member whose account is gone keeps its row, without an e-mail.
    context.memberships.rows.set('mem_zed', {
      ...context.memberships.rows.get('mem_bob')!,
      id: 'mem_zed',
      accountId: 'usr_gone',
    });
    const list = new ListAdminMembers(context.organizations, context.memberships, context.people);

    const first = await list.execute(organizationId, { limit: 2 });
    expect(first.items.map((item) => [item.membership.id, item.email])).toEqual([
      [adaMembershipId, 'usr_ada@example.com'],
      ['mem_bob', 'usr_bob@example.com'],
    ]);
    expect(first.nextCursor).toBe('mem_bob');

    const second = await list.execute(organizationId, { limit: 2, after: 'mem_bob' });
    expect(second.items.map((item) => [item.membership.id, item.email])).toEqual([
      ['mem_zed', null],
    ]);
    expect(second.nextCursor).toBeNull();
  });

  it('does not find an unknown organization', async () => {
    const context = setup();
    const list = new ListAdminMembers(context.organizations, context.memberships, context.people);
    await expect(
      list.execute(generateId(ORGANIZATION_ID_PREFIX, now.getTime()), { limit: 5 }),
    ).rejects.toBeInstanceOf(OrganizationNotFoundError);
  });
});

// The smallest PNG the reader accepts, with a text chunk it removes.
const chunk = (type: string, data = Buffer.alloc(0)) => {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  return Buffer.concat([length, Buffer.from(type, 'latin1'), data, Buffer.alloc(4)]);
};
const logo = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', Buffer.alloc(13, 1)),
  chunk('tEXt', Buffer.from('Author\0Ada')),
  chunk('IEND'),
]);

describe('organization logos (ADR-026)', () => {
  it('lets a member holding organization.update upload a logo Pilo serves', async () => {
    const context = setup();
    const { organizationId } = await withTeam(context);
    await expect(
      context.changeLogo.upload({ sessionToken: 'bob', organizationId, bytes: logo }),
    ).rejects.toThrow(PermissionDeniedError);
    const access = await context.changeLogo.upload({
      sessionToken: 'ada',
      organizationId,
      bytes: logo,
    });
    const logoUrl = access.organization.toState().logoUrl ?? '';
    expect(logoUrl).toMatch(/^\/v1\/organization-logos\/olg_[0-9a-z]{40}$/);
    const served = await context.logos.read(logoUrl.split('/').at(-1) ?? '');
    expect(served.contentType).toBe('image/png');
    expect(served.bytes.toString('latin1')).not.toContain('Author');
    expect(served.digest).toMatch(/^[0-9a-f]{64}$/);
    expect((await context.organizations.findById(organizationId))?.toState().logoUrl).toBe(logoUrl);

    // A new upload gets a new address: the previous one stops answering.
    const next = await context.changeLogo.upload({
      sessionToken: 'ada',
      organizationId,
      bytes: logo,
    });
    expect(next.organization.toState().logoUrl).not.toBe(logoUrl);
    await expect(context.logos.read(logoUrl.split('/').at(-1) ?? '')).rejects.toThrow(
      OrganizationLogoNotFoundError,
    );
    await expect(context.logos.read('nope')).rejects.toThrow(OrganizationLogoNotFoundError);
  });

  it("takes the application's own https address instead, and removes either", async () => {
    const context = setup();
    const { organizationId } = await withTeam(context);
    await context.changeLogo.upload({ sessionToken: 'ada', organizationId, bytes: logo });
    await expect(
      context.rename.execute({
        sessionToken: 'ada',
        organizationId,
        logoUrl: 'http://cdn.example.com/acme.png',
      }),
    ).rejects.toThrow(OrganizationsInvalidError);
    const own = await context.rename.execute({
      sessionToken: 'ada',
      organizationId,
      logoUrl: 'https://cdn.example.com/acme.png',
    });
    expect(own.organization.toState()).toMatchObject({
      name: 'Acme',
      logoUrl: 'https://cdn.example.com/acme.png',
    });
    // The stored image went with it.
    expect(context.logoStore.rows.size).toBe(0);
    const removed = await context.changeLogo.remove({ sessionToken: 'ada', organizationId });
    expect(removed.organization.toState().logoUrl).toBeNull();
  });

  it('lets the admin upload and remove a logo, for an organization of the application', async () => {
    const context = setup();
    const { organizationId } = await withTeam(context);
    await expect(
      context.adminLogo.upload({ organizationId: 'org_unknown', bytes: logo }),
    ).rejects.toThrow(OrganizationNotFoundError);
    await context.adminLogo.upload({ organizationId, bytes: logo });
    expect(context.logoStore.rows.size).toBe(1);
    await expect(
      context.adminLogo.upload({ organizationId, bytes: Buffer.from('<svg/>') }),
    ).rejects.toThrow(ImageFormatUnsupportedError);
    await context.adminLogo.remove({ organizationId });
    expect(context.logoStore.rows.size).toBe(0);
    expect((await context.organizations.findById(organizationId))?.toState().logoUrl).toBeNull();
  });
});
