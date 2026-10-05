import { createDatabaseConnection, withTenantContext } from '@pilo-platform/database';
import { testDatabaseUrl, truncateAllTables } from '@pilo-platform/testing';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { builtInRoleStates } from '../application/testing.js';
import { Membership } from '../domain/membership.js';
import { Organization } from '../domain/organization.js';
import { BUILT_IN_ROLE_IDS } from '../domain/organizations.constants.js';
import type { RoleState } from '../domain/organizations.types.js';
import { Role } from '../domain/role.js';
import { PostgresMembershipRepository } from './postgres-membership.repository.js';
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

describe('organizations persistence', () => {
  const admin = createDatabaseConnection({ url: testDatabaseUrl(), poolMax: 2 });
  const restrictedPool = new Pool({ connectionString: testDatabaseUrl(), max: 2 });
  restrictedPool.on('connect', (client) => {
    void client.query(`set role ${APP_ROLE}`);
  });
  const db = drizzle({ client: restrictedPool });
  const organizations = new PostgresOrganizationRepository(db);
  const memberships = new PostgresMembershipRepository(db);
  const roles = new PostgresRoleRepository(db);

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
  beforeEach(() => truncateAllTables(admin.pool));
  afterAll(async () => {
    await restrictedPool.end();
    await admin.pool.end();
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
    // Assigned roles cannot be deleted, even though the deleting query sees no membership.
    await expect(roles.delete(role.id)).resolves.toBe('in_use');
    await memberships.change('org_ada', (members) => members.delete('mem_bob'));
    await expect(roles.delete(role.id)).resolves.toBe('deleted');
  });
});
