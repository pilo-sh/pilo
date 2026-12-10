import { createDatabaseConnection, DEFAULT_APPLICATION_ID } from '@pilo/database';
import { expectListReadByPage, testDatabaseUrl, truncateAllTables } from '@pilo/testing';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BUILT_IN_ROLE_IDS } from '../domain/organizations.constants.js';
import type { OrganizationEventWriter } from './organizations.types.js';
import { PostgresAccessRequestRepository } from './postgres-access-request.repository.js';
import { PostgresInvitationRepository } from './postgres-invitation.repository.js';
import { PostgresMembershipRepository } from './postgres-membership.repository.js';
import { PostgresOrganizationRepository } from './postgres-organization.repository.js';

const now = new Date('2026-10-05T10:00:00.000Z');
// A role like the API's database user in production: neither superuser nor BYPASSRLS.
const APP_ROLE = 'platform_rls_test';
const OTHER_APPLICATION = 'app_10000000000000000000000000';
const MEMBER = BUILT_IN_ROLE_IDS.member;

// The instant of the `index`-th row of a list: three rows share each millisecond, two of them to
// the microsecond, so the order rests on the id; ids run against time, so it never rests on them
// alone.
function instant(index: number): string {
  const millisecond = String(Math.floor(index / 3)).padStart(3, '0');
  return `2026-10-01T08:00:00.${millisecond}${index % 3 === 0 ? '000' : '500'}Z`;
}

function suffix(index: number): string {
  return String(99 - index).padStart(2, '0');
}

// The same rows in each of the three organizations.
async function inEachOrganization(
  insert: (organizationId: string, tag: string, application: string) => Promise<unknown>,
) {
  await insert('org_a', 'a', DEFAULT_APPLICATION_ID);
  await insert('org_b', 'b', DEFAULT_APPLICATION_ID);
  await insert('org_x', 'x', OTHER_APPLICATION);
}

// The runtime lists of the organizations domain read page by page in their query (#415), against
// the whole list read by plain SQL, through a role row level security applies to.
describe('organization lists read page by page', () => {
  const admin = createDatabaseConnection(
    { url: testDatabaseUrl(), poolMax: 2 },
    { outsideAnyApplication: DEFAULT_APPLICATION_ID },
  );
  const restrictedPool = new Pool({ connectionString: testDatabaseUrl(), max: 2 });
  restrictedPool.on('connect', (client) => {
    void client.query(`set role ${APP_ROLE}`);
  });
  const db = drizzle({ client: restrictedPool });
  const outbound: OrganizationEventWriter = { record: async () => undefined };
  const organizations = new PostgresOrganizationRepository(db, outbound);
  const memberships = new PostgresMembershipRepository(db, outbound);
  const invitations = new PostgresInvitationRepository(db, outbound);
  const accessRequests = new PostgresAccessRequestRepository(db, outbound);

  const idsOf = async (query: string, values: unknown[] = []) =>
    (await admin.pool.query<{ id: string }>(query, values)).rows.map((row) => row.id);
  const remove = (table: string) => async (id: string) => {
    await admin.pool.query(`delete from ${table} where id = $1`, [id]);
  };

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
  const forgetOtherApplication = async () => {
    await admin.pool.query(`delete from roles where application_id = $1`, [OTHER_APPLICATION]);
    await admin.pool.query(`delete from applications where id = $1`, [OTHER_APPLICATION]);
  };
  beforeEach(async () => {
    await truncateAllTables(admin.pool);
    await forgetOtherApplication();
    // Two organizations of this application, and one of another application: every list below
    // has rows in each, at the same instants.
    await admin.pool.query(
      `insert into applications (id, slug, name) values ($1, 'other', 'Other')`,
      [OTHER_APPLICATION],
    );
    await admin.pool.query(
      `insert into roles (id, key, name, scope, permissions, created_at, updated_at, application_id)
       values ($1, 'member', 'Member', 'organization', '{}', now(), now(), $2)`,
      [MEMBER, OTHER_APPLICATION],
    );
    await admin.pool.query(
      `insert into organizations (id, name, created_by, created_at, updated_at, application_id)
       values ('org_a', 'A', 'usr_ada', now(), now(), $1), ('org_b', 'B', 'usr_ada', now(), now(), $1),
              ('org_x', 'X', 'usr_ada', now(), now(), $2)`,
      [DEFAULT_APPLICATION_ID, OTHER_APPLICATION],
    );
  });
  afterAll(async () => {
    await truncateAllTables(admin.pool);
    await forgetOtherApplication();
    await restrictedPool.end();
    await admin.pool.end();
  });

  it('reads the members of an organization', async () => {
    await inEachOrganization((organizationId, tag, application) =>
      Promise.all(
        Array.from({ length: 11 }, (_, index) =>
          admin.pool.query(
            `insert into organization_memberships (id, organization_id, account_id, role_id, created_at, updated_at, application_id)
             values ($1, $2, $3, $4, $5, $5, $6)`,
            [
              `mem_${tag}_${suffix(index)}`,
              organizationId,
              `usr_${index}`,
              MEMBER,
              instant(index),
              application,
            ],
          ),
        ),
      ),
    );
    const expected = await idsOf(
      `select id from organization_memberships where organization_id = 'org_a' order by created_at, id`,
    );
    expect(expected).toHaveLength(11);
    // The order the whole list always had.
    expect((await memberships.list('org_a')).map((membership) => membership.id)).toEqual(expected);
    await expectListReadByPage({
      read: (request) => memberships.listPage('org_a', request),
      idOf: (membership) => membership.id,
      expected,
      remove: remove('organization_memberships'),
    });
    // Another organization's members, or another application's, are never read from here.
    const all = await memberships.listPage('org_a', { limit: 100 });
    expect(all.every((row) => row.item.organizationId === 'org_a')).toBe(true);
    await expect(memberships.listPage('org_x', { limit: 100 })).resolves.toEqual([]);
  });

  const invite = (status: string, expiresAt: string) =>
    inEachOrganization((organizationId, tag, application) =>
      Promise.all(
        Array.from({ length: 12 }, (_, index) =>
          admin.pool.query(
            `insert into organization_invitations (id, organization_id, email, role_id, token_hash, invited_by, status, expires_at, created_at, updated_at, application_id)
             values ($1, $2, $3, $4, $5, 'usr_ada', $6, $7, $8, $8, $9)`,
            [
              `inv_${tag}_${suffix(index)}`,
              organizationId,
              `p${index}@example.com`,
              MEMBER,
              `hash_${tag}_${index}`,
              // One invitation in six is no longer pending.
              index % 6 === 5 ? 'accepted' : status,
              // One in four is past its expiry.
              index % 4 === 3 ? '2026-10-01T00:00:00Z' : expiresAt,
              instant(index),
              application,
            ],
          ),
        ),
      ),
    );

  it('reads the pending invitations of an organization, expired ones included', async () => {
    await invite('pending', '2026-10-12T00:00:00Z');
    const expected = await idsOf(
      `select id from organization_invitations where organization_id = 'org_a' and status = 'pending' order by created_at, id`,
    );
    expect(expected).toHaveLength(10);
    await expectListReadByPage({
      read: (request) => invitations.listPendingPage('org_a', request),
      idOf: (invitation) => invitation.id,
      expected,
      remove: remove('organization_invitations'),
    });
    await expect(invitations.listPendingPage('org_x', { limit: 100 })).resolves.toEqual([]);
  });

  it('reads the invitations waiting for an email address, in every organization', async () => {
    // Sent to the same address by every organization, at the same instants.
    await inEachOrganization((organizationId, tag, application) =>
      admin.pool
        .query(
          `insert into organizations (id, name, created_by, created_at, updated_at, application_id)
           select $1 || '_' || g, 'More', 'usr_ada', now(), now(), $2 from generate_series(0, 5) g`,
          [organizationId, application],
        )
        .then(() =>
          Promise.all(
            Array.from({ length: 6 }, (_, index) =>
              admin.pool.query(
                `insert into organization_invitations (id, organization_id, email, role_id, token_hash, invited_by, status, expires_at, created_at, updated_at, application_id)
               values ($1, $2, 'bob@example.com', $3, $4, 'usr_ada', $5, $6, $7, $7, $8)`,
                [
                  `inv_${tag}_${suffix(index)}`,
                  `${organizationId}_${index}`,
                  MEMBER,
                  `hash_${tag}_${index}`,
                  index === 4 ? 'declined' : 'pending',
                  // Expired at the very instant asked about: no longer waiting.
                  index === 2 ? now.toISOString() : '2026-10-12T00:00:00Z',
                  instant(index),
                  application,
                ],
              ),
            ),
          ),
        ),
    );
    await admin.pool.query(
      `insert into organization_invitations (id, organization_id, email, role_id, token_hash, invited_by, status, expires_at, created_at, updated_at)
       values ('inv_eve', 'org_a', 'eve@example.com', $1, 'hash_eve', 'usr_ada', 'pending', '2026-10-12T00:00:00Z', $2, $2)`,
      [MEMBER, instant(1)],
    );
    const expected = await idsOf(
      `select id from organization_invitations
       where email = 'bob@example.com' and status = 'pending' and expires_at > $1 and application_id = $2
       order by created_at, id`,
      [now, DEFAULT_APPLICATION_ID],
    );
    // Four in each of the two organizations of this application.
    expect(expected).toHaveLength(8);
    await expectListReadByPage({
      read: (request) => invitations.listWaitingPageForEmail('bob@example.com', now, request),
      idOf: (invitation) => invitation.id,
      expected,
      remove: remove('organization_invitations'),
    });
    // Another person's invitation is never read with this address.
    const mine = await invitations.listWaitingPageForEmail('bob@example.com', now, { limit: 100 });
    expect(mine.every((row) => row.item.email === 'bob@example.com')).toBe(true);
  });

  it('reads the pending access requests of an organization', async () => {
    await inEachOrganization((organizationId, tag, application) =>
      Promise.all(
        Array.from({ length: 12 }, (_, index) =>
          admin.pool.query(
            `insert into organization_access_requests (id, organization_id, account_id, status, created_at, updated_at, application_id)
             values ($1, $2, $3, $4, $5, $5, $6)`,
            [
              `acr_${tag}_${suffix(index)}`,
              organizationId,
              `usr_${index}`,
              index % 6 === 5 ? 'refused' : 'pending',
              instant(index),
              application,
            ],
          ),
        ),
      ),
    );
    const expected = await idsOf(
      `select id from organization_access_requests where organization_id = 'org_a' and status = 'pending' order by created_at, id`,
    );
    expect(expected).toHaveLength(10);
    await expectListReadByPage({
      read: (request) => accessRequests.listPendingPage('org_a', request),
      idOf: (request) => request.id,
      expected,
      remove: remove('organization_access_requests'),
    });
    await expect(accessRequests.listPendingPage('org_x', { limit: 100 })).resolves.toEqual([]);
  });

  // One account in ten organizations of this application (one of them deleted), another account
  // in the same ones, and the same account in an organization of another application.
  const joinTen = async () => {
    await admin.pool.query(
      `insert into organizations (id, name, created_by, created_at, updated_at, deleted_at, kind)
       select 'org_' || lpad((99 - g)::text, 2, '0'), 'Team ' || g, 'usr_ada', now(), now(),
              case when g = 4 then now() end, case when g = 7 then 'PERSONAL' else 'TEAM' end
       from generate_series(0, 9) g`,
    );
    await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        admin.pool.query(
          `insert into organization_memberships (id, organization_id, account_id, role_id, created_at, updated_at)
           values ($1, $2, 'usr_bob', $3, $4, $4), ($5, $2, 'usr_eve', $3, $4, $4)`,
          [
            `mem_bob_${suffix(index)}`,
            `org_${suffix(index)}`,
            MEMBER,
            instant(index),
            `mem_eve_${suffix(index)}`,
          ],
        ),
      ),
    );
    await admin.pool.query(
      `insert into organization_memberships (id, organization_id, account_id, role_id, created_at, updated_at, application_id)
       values ('mem_bob_x', 'org_x', 'usr_bob', $1, $2, $2, $3)`,
      [MEMBER, instant(2), OTHER_APPLICATION],
    );
  };
  const organizationsOfBob = (column: string) =>
    idsOf(
      `select ${column} as id from organization_memberships m join organizations o on o.id = m.organization_id
       where m.account_id = 'usr_bob' and o.deleted_at is null and m.application_id = $1
       order by m.created_at, m.id`,
      [DEFAULT_APPLICATION_ID],
    );

  it("reads a person's organizations, oldest membership first", async () => {
    await joinTen();
    const expected = await organizationsOfBob('o.id');
    expect(expected).toHaveLength(9);
    expect(
      (await organizations.listForAccount('usr_bob')).map((access) => access.organization.id),
    ).toEqual(expected);
    // The person's own list names an item by its organization.
    await expectListReadByPage({
      read: (request) => organizations.listPageForAccount('usr_bob', request, 'organization'),
      idOf: (access) => access.organization.id,
      expected,
      remove: async (organizationId) => {
        await admin.pool.query(
          `delete from organization_memberships where organization_id = $1 and account_id = 'usr_bob'`,
          [organizationId],
        );
      },
    });
    const all = await organizations.listPageForAccount('usr_bob', { limit: 100 }, 'organization');
    expect(all.every((row) => row.item.membership.accountId === 'usr_bob')).toBe(true);
    expect(all.map((row) => row.item.organization.id)).not.toContain('org_x');
  });

  it('reads the organizations of an account for a backend, named by the membership', async () => {
    await joinTen();
    const expected = await organizationsOfBob('m.id');
    await expectListReadByPage({
      read: (request) => organizations.listPageForAccount('usr_bob', request, 'membership'),
      idOf: (access) => access.membership.id,
      expected,
      remove: remove('organization_memberships'),
    });
  });

  it('tells whether an account belongs to an organization, and to a personal one', async () => {
    await expect(organizations.standingOf('usr_bob')).resolves.toEqual({
      member: false,
      personal: false,
    });
    await joinTen();
    await expect(organizations.standingOf('usr_bob')).resolves.toEqual({
      member: true,
      personal: true,
    });
    await admin.pool.query(`update organizations set deleted_at = now() where kind = 'PERSONAL'`);
    await expect(organizations.standingOf('usr_bob')).resolves.toEqual({
      member: true,
      personal: false,
    });
    await admin.pool.query(`update organizations set deleted_at = now()`);
    await expect(organizations.standingOf('usr_bob')).resolves.toEqual({
      member: false,
      personal: false,
    });
  });
});
