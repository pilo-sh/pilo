import {
  createDatabaseConnection,
  withTenantContext,
  DEFAULT_APPLICATION_ID,
} from '@pilo/database';
import { testDatabaseUrl, truncateAllTables } from '@pilo/testing';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { builtInRoleStates } from '../application/testing.js';
import { AccessRequest } from '../domain/access-request.js';
import { Invitation } from '../domain/invitation.js';
import { Membership } from '../domain/membership.js';
import { Organization } from '../domain/organization.js';
import { BUILT_IN_ROLE_IDS } from '../domain/organizations.constants.js';
import type { RoleState } from '../domain/organizations.types.js';
import type { OrganizationEventWriter } from './organizations.types.js';
import { Role } from '../domain/role.js';
import { PostgresAccessRequestRepository } from './postgres-access-request.repository.js';
import { PostgresInvitationRepository } from './postgres-invitation.repository.js';
import { PostgresMembershipRepository } from './postgres-membership.repository.js';
import { PostgresOrganizationActivityRecorder } from './postgres-organization-activity-recorder.js';
import { PostgresOrganizationActivityRepository } from './postgres-organization-activity.repository.js';
import { PostgresOrganizationRepository } from './postgres-organization.repository.js';
import { PostgresRoleRepository } from './postgres-role.repository.js';

const now = new Date('2026-10-05T10:00:00.000Z');
// A role like the API's database user in production: neither superuser nor BYPASSRLS
// (the test container's user is a superuser, which always bypasses row level security).
const APP_ROLE = 'platform_rls_test';

function describeRole(state: RoleState): string {
  return `${state.id} ${state.key} ${state.name} ${state.scope} ${state.permissions.toSorted().join(',')}`;
}

function organizationOf(accountId: string, suffix: string) {
  const organization = Organization.create({
    id: `org_${suffix}`,
    name: `Org ${suffix}`,
    createdBy: accountId,
    now,
  });
  const owner = Membership.create({
    id: `mem_${suffix}`,
    organizationId: organization.id,
    accountId,
    roleId: BUILT_IN_ROLE_IDS.owner,
    now,
  });
  return { organization, owner };
}

// A sales event as the catalog reports it, `minute` minutes after now.
function event(type: string, organizationId: string, minute: number) {
  return {
    type,
    data: { organizationId, subscriptionId: `sub_${minute}` },
    occurredAt: new Date(now.getTime() + minute * 60_000),
  };
}

// A member of Ada's organization, as an event names them.
function memberOf(accountId: string, membershipId: string, roleId: string) {
  return { organizationId: 'org_ada', membershipId, accountId, roleId };
}

// Distinct times keep the activity's order (ids grow with time).
function minutesLater(minutes: number): Date {
  return new Date(now.getTime() + minutes * 60_000);
}

describe('organizations persistence', () => {
  const admin = createDatabaseConnection(
    { url: testDatabaseUrl(), poolMax: 2 },
    {
      // Repositories called outside any application, as fixtures are (#324).
      outsideAnyApplication: DEFAULT_APPLICATION_ID,
    },
  );
  const restrictedPool = new Pool({ connectionString: testDatabaseUrl(), max: 2 });
  restrictedPool.on('connect', (client) => {
    void client.query(`set role ${APP_ROLE}`);
  });
  const db = drizzle({ client: restrictedPool });
  // The outbox as the apps/api bridge writes it (ADR-018 § 3): a row per event, in the transaction
  // of the change. `failing` makes the write fail, as a refused event would.
  const outbox = { failing: false, sequence: 0 };
  const outbound: OrganizationEventWriter = {
    record: async (tx, events) => {
      if (outbox.failing) {
        throw new Error('The outbox refused the event');
      }
      for (const sent of events) {
        outbox.sequence += 1;
        // oxlint-disable-next-line no-await-in-loop -- in order, in the same transaction
        await tx.execute(
          sql`insert into webhook_events (id, type, data, occurred_at) values (${`evt_test_${String(outbox.sequence).padStart(4, '0')}`}, ${sent.type}, ${JSON.stringify(sent.data)}::jsonb, ${sent.occurredAt.toISOString()}::timestamptz)`,
        );
      }
    },
  };
  const sentEvents = async () =>
    (
      await admin.pool.query<{ type: string; data: Record<string, unknown> }>(
        'select type, data from webhook_events order by id',
      )
    ).rows.map((row) => [row.type, row.data]);
  const organizations = new PostgresOrganizationRepository(db, outbound);
  const memberships = new PostgresMembershipRepository(db, outbound);
  const roles = new PostgresRoleRepository(db);
  const invitations = new PostgresInvitationRepository(db, outbound);
  const accessRequests = new PostgresAccessRequestRepository(db, outbound);

  beforeAll(async () => {
    await admin.pool.query(`
      do $$ begin
        if not exists (select from pg_roles where rolname = '${APP_ROLE}') then
          create role ${APP_ROLE} nologin nosuperuser nobypassrls;
        end if;
      end $$;
      grant usage on schema public to ${APP_ROLE};
      grant select, insert, update, delete on all tables in schema public to ${APP_ROLE};
    `);
  });
  beforeEach(async () => {
    outbox.failing = false;
    await truncateAllTables(admin.pool);
  });
  afterAll(async () => {
    await restrictedPool.end();
    await admin.pool.end();
  });

  it('records activity in the reporting transaction, isolated per organization', async () => {
    const ada = organizationOf('usr_ada', 'ada');
    const bob = organizationOf('usr_bob', 'bob');
    await organizations.create(ada.organization, ada.owner);
    await organizations.create(bob.organization, bob.owner);
    const recorder = new PostgresOrganizationActivityRecorder();
    const activity = new PostgresOrganizationActivityRepository(db);

    // In Ada's own context, like the catalog's unit of work; the expired checkout is not kept.
    await withTenantContext(db, { organizationId: 'org_ada' }, (tx) =>
      recorder.record(tx, [
        event('subscription.started', 'org_ada', 1),
        event('checkout.expired', 'org_ada', 2),
        event('subscription.renewed', 'org_ada', 3),
      ]),
    );
    // A change that rolls back leaves no entry.
    await expect(
      withTenantContext(db, { organizationId: 'org_ada' }, async (tx) => {
        await recorder.record(tx, [event('subscription.ended', 'org_ada', 4)]);
        throw new Error('rolled back');
      }),
    ).rejects.toThrow('rolled back');
    // Another organization's context cannot write Bob's activity.
    await expect(
      withTenantContext(db, { organizationId: 'org_ada' }, (tx) =>
        recorder.record(tx, [event('subscription.started', 'org_bob', 5)]),
      ),
    ).rejects.toMatchObject({ cause: { message: expect.stringMatching(/row-level security/) } });

    const sales = ['sales' as const];
    const listed = await activity.list({ organizationId: 'org_ada', limit: 10, categories: sales });
    expect(listed.map((entry) => [entry.type, entry.category])).toEqual([
      ['subscription.renewed', 'sales'],
      ['subscription.started', 'sales'],
    ]);
    expect(
      await activity.list({
        organizationId: 'org_ada',
        limit: 10,
        categories: sales,
        before: listed[0]!.id,
      }),
    ).toHaveLength(1);
    expect(
      await activity.list({ organizationId: 'org_bob', limit: 10, categories: sales }),
    ).toEqual([]);
    // Without a tenant context, nothing is visible.
    const { rows } = await restrictedPool.query('select id from organization_activity');
    expect(rows).toEqual([]);
  });

  it("records the members' activity with each change", async () => {
    const ada = organizationOf('usr_ada', 'ada');
    await organizations.create(ada.organization, ada.owner);
    const invitation = Invitation.issue({
      id: 'inv_bob',
      organizationId: 'org_ada',
      email: 'bob@example.com',
      roleId: BUILT_IN_ROLE_IDS.member,
      tokenHash: 'hash_bob',
      invitedBy: 'usr_ada',
      now: minutesLater(1),
    });
    await invitations.insert(invitation);
    invitation.accept('usr_bob', minutesLater(2));
    const bob = Membership.create({
      id: 'mem_bob',
      organizationId: 'org_ada',
      accountId: 'usr_bob',
      roleId: BUILT_IN_ROLE_IDS.member,
      now: minutesLater(2),
    });
    await invitations.accept(invitation, bob);
    await memberships.change('org_ada', async (members) => {
      const found = await members.findById('mem_bob');
      found?.changeRole(BUILT_IN_ROLE_IDS.admin, minutesLater(3));
      await members.save(found!, 'usr_ada');
      // Saving the same role again reports nothing.
      await members.save(found!, 'usr_ada');
    });
    await memberships.change('org_ada', (members) => members.delete('mem_bob', 'usr_ada'));

    const activity = new PostgresOrganizationActivityRepository(db);
    const entries = await activity.list({ organizationId: 'org_ada', limit: 10 });
    expect(entries.map((entry) => [entry.category, entry.type, entry.data])).toEqual([
      [
        'members',
        'member.removed',
        {
          organizationId: 'org_ada',
          membershipId: 'mem_bob',
          accountId: 'usr_bob',
          roleId: BUILT_IN_ROLE_IDS.admin,
          actorAccountId: 'usr_ada',
        },
      ],
      [
        'members',
        'member.role_changed',
        expect.objectContaining({
          roleId: BUILT_IN_ROLE_IDS.admin,
          previousRoleId: BUILT_IN_ROLE_IDS.member,
        }),
      ],
      [
        'members',
        'member.joined',
        expect.objectContaining({ accountId: 'usr_bob', via: 'invitation' }),
      ],
      [
        'members',
        'invitation.sent',
        {
          organizationId: 'org_ada',
          invitationId: 'inv_bob',
          roleId: BUILT_IN_ROLE_IDS.member,
          invitedBy: 'usr_ada',
        },
      ],
      [
        'members',
        'member.joined',
        expect.objectContaining({ accountId: 'usr_ada', via: 'creation' }),
      ],
    ]);
    expect(
      await activity.list({ organizationId: 'org_ada', limit: 10, categories: ['sales'] }),
    ).toEqual([]);

    // The same changes are in the outbox (ADR-018 § 2), ids only; an invitation sent is not.
    expect(await sentEvents()).toEqual([
      [
        'member.joined',
        {
          ...memberOf('usr_ada', 'mem_ada', BUILT_IN_ROLE_IDS.owner),
          actorAccountId: 'usr_ada',
          via: 'creation',
        },
      ],
      [
        'member.joined',
        {
          ...memberOf('usr_bob', 'mem_bob', BUILT_IN_ROLE_IDS.member),
          actorAccountId: 'usr_bob',
          via: 'invitation',
        },
      ],
      [
        'member.role_changed',
        {
          ...memberOf('usr_bob', 'mem_bob', BUILT_IN_ROLE_IDS.admin),
          actorAccountId: 'usr_ada',
          previousRoleId: BUILT_IN_ROLE_IDS.member,
        },
      ],
      [
        'member.removed',
        { ...memberOf('usr_bob', 'mem_bob', BUILT_IN_ROLE_IDS.admin), actorAccountId: 'usr_ada' },
      ],
    ]);
  });

  it('reports a member accepted from an access request with who accepted it', async () => {
    const ada = organizationOf('usr_ada', 'ada');
    await organizations.create(ada.organization, ada.owner);
    const request = AccessRequest.create({
      id: 'acr_bob',
      organizationId: 'org_ada',
      accountId: 'usr_bob',
      message: null,
      now: minutesLater(1),
    });
    await accessRequests.insert(request);
    request.accept(BUILT_IN_ROLE_IDS.member, 'usr_ada', minutesLater(2));
    await accessRequests.accept(
      request,
      Membership.create({
        id: 'mem_bob',
        organizationId: 'org_ada',
        accountId: 'usr_bob',
        roleId: BUILT_IN_ROLE_IDS.member,
        now: minutesLater(2),
      }),
    );

    expect((await sentEvents()).at(-1)).toEqual([
      'member.joined',
      {
        organizationId: 'org_ada',
        membershipId: 'mem_bob',
        accountId: 'usr_bob',
        roleId: BUILT_IN_ROLE_IDS.member,
        actorAccountId: 'usr_ada',
        via: 'access_request',
      },
    ]);
  });

  it('writes an event with its change or neither', async () => {
    const ada = organizationOf('usr_ada', 'ada');
    await organizations.create(ada.organization, ada.owner);
    const bob = Membership.create({
      id: 'mem_bob',
      organizationId: 'org_ada',
      accountId: 'usr_bob',
      roleId: BUILT_IN_ROLE_IDS.member,
      now: minutesLater(1),
    });
    const invitation = Invitation.issue({
      id: 'inv_bob',
      organizationId: 'org_ada',
      email: 'bob@example.com',
      roleId: BUILT_IN_ROLE_IDS.member,
      tokenHash: 'hash_bob',
      invitedBy: 'usr_ada',
      now: minutesLater(1),
    });
    await invitations.insert(invitation);
    const accepted = Invitation.restore(invitation.toState());
    accepted.accept('usr_bob', minutesLater(1));
    const activity = new PostgresOrganizationActivityRepository(db);
    const typesOf = async () =>
      (await activity.list({ organizationId: 'org_ada', limit: 10 })).map((entry) => entry.type);

    // An event the outbox refuses takes the change with it: no member, no activity entry, and the
    // invitation stays pending.
    outbox.failing = true;
    await expect(invitations.accept(accepted, bob)).rejects.toThrow('The outbox refused');
    expect(await memberships.isMember('org_ada', 'usr_bob')).toBe(false);
    expect((await invitations.findById('org_ada', 'inv_bob'))?.statusAt(minutesLater(1))).toBe(
      'pending',
    );
    expect(await typesOf()).toEqual(['invitation.sent', 'member.joined']);
    outbox.failing = false;
    await invitations.accept(accepted, bob);

    // A change that rolls back emits nothing: the removal below is undone with its event.
    const before = await sentEvents();
    await expect(
      memberships.change('org_ada', async (members) => {
        await members.delete('mem_bob', 'usr_ada');
        throw new Error('The change failed afterwards');
      }),
    ).rejects.toThrow('The change failed afterwards');
    expect(await memberships.isMember('org_ada', 'usr_bob')).toBe(true);
    expect(await sentEvents()).toEqual(before);
    expect(await typesOf()).not.toContain('member.removed');
  });

  it('reports the deletion of an organization once, with who deleted it', async () => {
    const ada = organizationOf('usr_ada', 'ada');
    const bob = organizationOf('usr_bob', 'bob');
    await organizations.create(ada.organization, ada.owner);
    await organizations.create(bob.organization, bob.owner);
    const deletions = async () =>
      (await sentEvents()).filter(([type]) => type === 'organization.deleted');

    // Renaming is not a deletion.
    ada.organization.rename('Ada & co', minutesLater(1));
    await organizations.save(ada.organization);
    expect(await deletions()).toEqual([]);

    // An event the outbox refuses leaves the organization in place.
    ada.organization.delete('usr_ada', minutesLater(2));
    outbox.failing = true;
    await expect(organizations.delete(ada.organization)).rejects.toThrow('The outbox refused');
    expect(await organizations.findSummary('org_ada')).not.toBeNull();
    outbox.failing = false;

    await organizations.delete(ada.organization);
    await organizations.delete(ada.organization);
    expect(await organizations.findSummary('org_ada')).toBeNull();
    expect(await organizations.findSummary('org_bob')).not.toBeNull();
    expect(await deletions()).toEqual([
      ['organization.deleted', { organizationId: 'org_ada', actorAccountId: 'usr_ada' }],
    ]);
    // Its memberships are kept: no member is reported removed.
    expect((await sentEvents()).map(([type]) => type)).not.toContain('member.removed');
  });

  it('seeds the built-in roles of the domain', async () => {
    const seeded = (await roles.list()).map((role) => describeRole(role.toState()));
    expect(seeded.toSorted()).toEqual(builtInRoleStates(now).map(describeRole).toSorted());
  });

  it('isolates tenants with row level security', async () => {
    const ada = organizationOf('usr_ada', 'ada');
    const bob = organizationOf('usr_bob', 'bob');
    await organizations.create(ada.organization, ada.owner);
    await organizations.create(bob.organization, bob.owner);

    // Without a tenant context, nothing is visible and nothing can be written.
    const { rows } = await restrictedPool.query('select id from organizations');
    expect(rows).toEqual([]);
    await expect(
      restrictedPool.query(
        `insert into organizations (id, name, created_by, created_at, updated_at)
         values ('org_rogue', 'Rogue', 'usr_eve', now(), now())`,
      ),
    ).rejects.toThrow(/row-level security/);

    // An account only sees its own organizations and memberships.
    expect(
      (await organizations.listForAccount('usr_ada')).map((access) => access.organization.id),
    ).toEqual(['org_ada']);
    await expect(organizations.findAccess('org_bob', 'usr_ada')).resolves.toBeNull();
    const visible = await withTenantContext(db, { accountId: 'usr_ada' }, async (tx) => {
      const result = await tx.execute('select id from organization_memberships');
      return result.rows;
    });
    expect(visible).toEqual([{ id: 'mem_ada' }]);
    expect((await memberships.list('org_bob')).map((membership) => membership.id)).toEqual([
      'mem_bob',
    ]);
  });

  it('lists every organization across tenants for the admin, newest first', async () => {
    const ada = organizationOf('usr_ada', 'ada');
    const bob = organizationOf('usr_bob', 'bob');
    const odd = organizationOf('usr_ada', 'odd');
    await organizations.create(ada.organization, ada.owner);
    await organizations.create(bob.organization, bob.owner);
    await organizations.create(
      Organization.restore({ ...odd.organization.toState(), name: '100% Done_' }),
      odd.owner,
    );
    await admin.pool.query(
      `insert into organization_memberships (id, organization_id, account_id, role_id, created_at, updated_at)
       values ('mem_bob_eve', 'org_bob', 'usr_eve', $1, now(), now())`,
      [BUILT_IN_ROLE_IDS.member],
    );

    const all = await organizations.list({ limit: 10 });
    expect(
      all.map(({ organization, ownerAccountId, memberCount }) => [
        organization.id,
        ownerAccountId,
        memberCount,
      ]),
    ).toEqual([
      ['org_odd', 'usr_ada', 1],
      ['org_bob', 'usr_bob', 2],
      ['org_ada', 'usr_ada', 1],
    ]);
    const ids = async (criteria: Parameters<typeof organizations.list>[0]) =>
      (await organizations.list(criteria)).map((listing) => listing.organization.id);
    expect(await ids({ limit: 1, before: 'org_odd' })).toEqual(['org_bob']);
    expect(await ids({ limit: 10, ownerAccountId: 'usr_ada' })).toEqual(['org_odd', 'org_ada']);
    expect(await ids({ limit: 10, ownerAccountId: 'usr_eve' })).toEqual([]);
    expect(await ids({ limit: 10, organizationId: 'org_bob' })).toEqual(['org_bob']);
    expect(await ids({ limit: 10, nameContains: 'ORG B' })).toEqual(['org_bob']);
    // `%` and `_` are searched as themselves.
    expect(await ids({ limit: 10, nameContains: '0% done_' })).toEqual(['org_odd']);
    expect(await ids({ limit: 10, nameContains: '%' })).toEqual(['org_odd']);

    // The cross-tenant read is the admin's only: without it, nothing is visible.
    const { rows } = await restrictedPool.query('select id from organizations');
    expect(rows).toEqual([]);
  });

  it('creates the automatic organization once per account', async () => {
    const attempts = ['one', 'two', 'three'].map((suffix) => organizationOf('usr_ada', suffix));
    const results = await Promise.all(
      attempts.map(({ organization, owner }) =>
        organizations.createAutomatically(organization, owner),
      ),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await organizations.listForAccount('usr_ada')).toHaveLength(1);
  });

  it('keeps one PERSONAL organization per account, whatever the concurrency', async () => {
    const personalOf = (accountId: string, suffix: string) => ({
      organization: Organization.createPersonal({ id: `org_${suffix}`, accountId, now }),
      owner: Membership.create({
        id: `mem_${suffix}`,
        organizationId: `org_${suffix}`,
        accountId,
        roleId: BUILT_IN_ROLE_IDS.owner,
        now,
      }),
    });
    const attempts = ['p1', 'p2', 'p3'].map((suffix) => personalOf('usr_ada', suffix));
    const results = await Promise.all(
      attempts.map(({ organization, owner }) => organizations.createPersonal(organization, owner)),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
    const [personal] = await organizations.listForAccount('usr_ada');
    expect(personal?.organization.toState()).toMatchObject({ kind: 'PERSONAL', name: null });
    // Teams are not limited; a team is always named, even outside the application.
    const team = organizationOf('usr_ada', 'team');
    await organizations.create(team.organization, team.owner);
    await expect(
      admin.pool.query(`update organizations set name = null where id = 'org_team'`),
    ).rejects.toThrow('organizations_team_name_check');
    // Converted, the same organization frees the account's PERSONAL slot.
    personal!.organization.convertToTeam('Acme', now);
    await organizations.save(personal!.organization);
    await expect(organizations.findSummary(personal!.organization.id)).resolves.toEqual({
      kind: 'TEAM',
      name: 'Acme',
    });
    const again = personalOf('usr_ada', 'p4');
    await expect(organizations.createPersonal(again.organization, again.owner)).resolves.toBe(true);
    expect(await organizations.listForAccount('usr_ada')).toHaveLength(3);
  });

  it('changes memberships under lock and protects assigned roles', async () => {
    const ada = organizationOf('usr_ada', 'ada');
    await organizations.create(ada.organization, ada.owner);
    const role = Role.define({
      id: 'rol_custom',
      name: 'Custom',
      scope: 'organization',
      permissions: [],
      now,
    });
    await expect(roles.insert(role)).resolves.toBe('saved');
    const sameName = Role.define({
      id: 'rol_other',
      name: 'Custom',
      scope: 'organization',
      permissions: [],
      now,
    });
    await expect(roles.insert(sameName)).resolves.toBe('name_taken');
    await admin.pool.query(
      `insert into organization_memberships (id, organization_id, account_id, role_id, created_at, updated_at)
       values ('mem_bob', 'org_ada', 'usr_bob', $1, '2026-10-06T00:00:00Z', '2026-10-06T00:00:00Z')`,
      [BUILT_IN_ROLE_IDS.member],
    );

    const owners = await memberships.change('org_ada', async (members) => {
      const bob = await members.findById('mem_bob');
      bob?.changeRole(role.id, now);
      if (bob) {
        await members.save(bob);
      }
      return members.countWithRole(BUILT_IN_ROLE_IDS.owner);
    });
    expect(owners).toBe(1);
    expect((await memberships.list('org_ada')).map((membership) => membership.roleId)).toEqual([
      BUILT_IN_ROLE_IDS.owner,
      role.id,
    ]);
    // The admin's member counts read every organization (#219).
    await expect(roles.memberCounts()).resolves.toEqual(
      expect.arrayContaining([
        { roleId: BUILT_IN_ROLE_IDS.owner, members: 1 },
        { roleId: role.id, members: 1 },
      ]),
    );
    // Assigned roles cannot be deleted, even though the deleting query sees no membership.
    await expect(roles.delete(role.id)).resolves.toBe('in_use');
    await memberships.change('org_ada', (members) => members.delete('mem_bob'));
    await expect(roles.delete(role.id)).resolves.toBe('deleted');
  });

  it('lets the invitee reach an invitation only through its token or their email', async () => {
    const ada = organizationOf('usr_ada', 'ada');
    await organizations.create(ada.organization, ada.owner);
    const issue = (email: string, tokenHash: string) =>
      Invitation.issue({
        id: `inv_${tokenHash}`,
        organizationId: 'org_ada',
        email,
        roleId: BUILT_IN_ROLE_IDS.member,
        tokenHash,
        invitedBy: 'usr_ada',
        now,
      });
    await expect(invitations.insert(issue('bob@example.com', 'h1'))).resolves.toBe('saved');
    await expect(invitations.insert(issue('bob@example.com', 'h2'))).resolves.toBe(
      'pending_exists',
    );
    await expect(invitations.insert(issue('carol@example.com', 'h3'))).resolves.toBe('saved');

    expect((await invitations.findByTokenHash('h1'))?.email).toBe('bob@example.com');
    await expect(invitations.findByTokenHash('unknown')).resolves.toBeNull();
    expect(
      (await invitations.listWaitingPageForEmail('bob@example.com', now, { limit: 100 })).map(
        (row) => row.item.id,
      ),
    ).toEqual(['inv_h1']);
    // By its id, only for the address it was sent to (#390): another's is as an unknown one.
    expect((await invitations.findByIdForEmail('inv_h1', 'bob@example.com'))?.id).toBe('inv_h1');
    await expect(invitations.findByIdForEmail('inv_h1', 'carol@example.com')).resolves.toBeNull();
    await expect(invitations.findByIdForEmail('inv_h3', 'bob@example.com')).resolves.toBeNull();
    await expect(invitations.findByIdForEmail('inv_none', 'bob@example.com')).resolves.toBeNull();
    // The invitation also shows its organization's name, nothing more.
    const visible = await withTenantContext(db, { tokenHash: 'h1' }, async (tx) => {
      const result = await tx.execute('select id from organizations');
      const others = await tx.execute('select id from organization_invitations');
      return [result.rows, others.rows];
    });
    expect(visible).toEqual([[{ id: 'org_ada' }], [{ id: 'inv_h1' }]]);
    const { rows } = await restrictedPool.query('select id from organization_invitations');
    expect(rows).toEqual([]);

    const invitation = await invitations.findByTokenHash('h1');
    invitation?.accept('usr_bob', now);
    const membership = Membership.create({
      id: 'mem_bob',
      organizationId: 'org_ada',
      accountId: 'usr_bob',
      roleId: BUILT_IN_ROLE_IDS.member,
      now,
    });
    await expect(invitations.accept(invitation!, membership)).resolves.toBe(true);
    await expect(memberships.isMember('org_ada', 'usr_bob')).resolves.toBe(true);
    // A new pending invitation for the same email is possible once the first one is used.
    await expect(invitations.insert(issue('bob@example.com', 'h4'))).resolves.toBe('saved');
  });

  it('lets requesters write and read only their own access requests', async () => {
    const ada = organizationOf('usr_ada', 'ada');
    await organizations.create(ada.organization, ada.owner);
    await expect(organizations.findSummary('org_ada')).resolves.toEqual({
      kind: 'TEAM',
      name: 'Org ada',
    });
    const request = (id: string) =>
      AccessRequest.create({
        id,
        organizationId: 'org_ada',
        accountId: 'usr_bob',
        message: 'Hi',
        now,
      });
    await expect(accessRequests.insert(request('acr_1'))).resolves.toBe('saved');
    await expect(accessRequests.insert(request('acr_2'))).resolves.toBe('pending_exists');
    expect((await accessRequests.findOwn('usr_bob', 'acr_1'))?.id).toBe('acr_1');
    await expect(accessRequests.findOwn('usr_eve', 'acr_1')).resolves.toBeNull();
    expect(
      (await accessRequests.listPendingPage('org_ada', { limit: 100 })).map((row) => row.item.id),
    ).toEqual(['acr_1']);
    // The requester's own pending requests, read in its account context (#216).
    expect((await accessRequests.listPendingOf('usr_bob')).map((item) => item.id)).toEqual([
      'acr_1',
    ]);
    await expect(accessRequests.listPendingOf('usr_eve')).resolves.toEqual([]);

    const pending = await accessRequests.findById('org_ada', 'acr_1');
    pending?.accept(BUILT_IN_ROLE_IDS.member, 'usr_ada', now);
    const membership = Membership.create({
      id: 'mem_bob',
      organizationId: 'org_ada',
      accountId: 'usr_bob',
      roleId: BUILT_IN_ROLE_IDS.member,
      now,
    });
    await expect(accessRequests.accept(pending!, membership)).resolves.toBe(true);
    await expect(accessRequests.findPending('org_ada', 'usr_bob')).resolves.toBeNull();
  });
});
