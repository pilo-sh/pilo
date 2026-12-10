import { createDatabaseConnection, DEFAULT_APPLICATION_ID } from '@pilo/database';
import { expectListReadByPage, testDatabaseUrl, truncateAllTables } from '@pilo/testing';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Project } from '../domain/project.js';
import { PostgresProjectAccessRequestRepository } from './postgres-project-access-request.repository.js';
import { PostgresProjectInvitationRepository } from './postgres-project-invitation.repository.js';
import { PostgresProjectMemberRepository } from './postgres-project-member.repository.js';
import { PostgresProjectRepository } from './postgres-project.repository.js';

const now = new Date('2026-10-05T10:00:00.000Z');
// A role like the API's database user in production: neither superuser nor BYPASSRLS.
const APP_ROLE = 'platform_rls_test';
const OTHER_APPLICATION = 'app_10000000000000000000000000';
const EDITOR = 'rol_builtin_editor';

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

function project(tag: string, index: number): string {
  return `prj_${tag}_${suffix(index)}`;
}

// The runtime lists of the projects domain read page by page in their query (#415), against the
// whole list read by plain SQL, through a role row level security applies to.
describe('project lists read page by page', () => {
  const admin = createDatabaseConnection(
    { url: testDatabaseUrl(), poolMax: 2 },
    { outsideAnyApplication: DEFAULT_APPLICATION_ID },
  );
  const restrictedPool = new Pool({ connectionString: testDatabaseUrl(), max: 2 });
  restrictedPool.on('connect', (client) => {
    void client.query(`set role ${APP_ROLE}`);
  });
  const db = drizzle({ client: restrictedPool });
  const projects = new PostgresProjectRepository(db, { record: async () => undefined });
  const members = new PostgresProjectMemberRepository(db);
  const invitations = new PostgresProjectInvitationRepository(db);
  const accessRequests = new PostgresProjectAccessRequestRepository(db);

  const idsOf = async (query: string, values: unknown[] = []) =>
    (await admin.pool.query<{ id: string }>(query, values)).rows.map((row) => row.id);
  const remove = (table: string) => async (id: string) => {
    await admin.pool.query(`delete from ${table} where id = $1`, [id]);
  };
  // Deleted as a member deletes it: kept, and no longer listed.
  const deleteProject = async (id: string) => {
    await admin.pool.query(`update projects set deleted_at = now() where id = $1`, [id]);
  };
  const forgetOtherApplication = async () => {
    await admin.pool.query(`delete from roles where application_id = $1`, [OTHER_APPLICATION]);
    await admin.pool.query(`delete from applications where id = $1`, [OTHER_APPLICATION]);
  };
  // The three places every list below has rows in, at the same instants: two organizations of
  // this application, and one of another application.
  const PLACES = [
    { organizationId: 'org_a', tag: 'a', application: DEFAULT_APPLICATION_ID },
    { organizationId: 'org_b', tag: 'b', application: DEFAULT_APPLICATION_ID },
    { organizationId: 'org_x', tag: 'x', application: OTHER_APPLICATION },
  ];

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
    await truncateAllTables(admin.pool);
    await forgetOtherApplication();
    await admin.pool.query(
      `insert into applications (id, slug, name) values ($1, 'other', 'Other')`,
      [OTHER_APPLICATION],
    );
    await admin.pool.query(
      `insert into roles (id, key, name, scope, permissions, created_at, updated_at, application_id)
       values ($1, 'editor', 'Editor', 'project', '{}', now(), now(), $2)`,
      [EDITOR, OTHER_APPLICATION],
    );
    // Twelve projects in each place, changed at the same instants: one in four is restricted,
    // one is deleted.
    for (const place of PLACES) {
      // oxlint-disable-next-line no-await-in-loop -- fixtures, one place at a time
      await admin.pool.query(
        `insert into projects (id, organization_id, name, visibility, metadata, created_by, created_at, updated_at, deleted_at, application_id)
         select 'prj_' || $1 || '_' || lpad((99 - g)::text, 2, '0'), $2, 'Project ' || g,
                case when g % 4 = 1 then 'restricted' else 'organization' end, '{}', 'usr_ada', now(),
                ('2026-10-01T08:00:00Z'::timestamptz + (g / 3) * interval '1 millisecond'
                  + case when g % 3 = 0 then interval '0' else interval '500 microseconds' end),
                case when g = 6 then now() end, $3
         from generate_series(0, 11) g`,
        [place.tag, place.organizationId, place.application],
      );
    }
  });
  afterAll(async () => {
    await truncateAllTables(admin.pool);
    await forgetOtherApplication();
    await restrictedPool.end();
    await admin.pool.end();
  });

  // Makes an account a member of some projects of each place.
  const join = async (accountId: string, indexes: number[]) => {
    for (const place of PLACES) {
      for (const index of indexes) {
        // oxlint-disable-next-line no-await-in-loop -- fixtures
        await admin.pool.query(
          `insert into project_members (id, project_id, organization_id, account_id, role_id, created_at, updated_at, application_id)
           values ($1, $2, $3, $4, $5, $6, $6, $7)`,
          [
            `pmb_${accountId}_${place.tag}_${suffix(index)}`,
            project(place.tag, index),
            place.organizationId,
            accountId,
            EDITOR,
            instant(index),
            place.application,
          ],
        );
      }
    }
  };

  it('reads the projects of an organization, most recently changed first', async () => {
    await join('usr_bob', [1, 2]);
    await admin.pool.query(
      `insert into project_pins (account_id, project_id, created_at) values ('usr_bob', $1, now())`,
      [project('a', 3)],
    );
    const expected = await idsOf(
      `select id from projects where organization_id = 'org_a' and deleted_at is null
       order by updated_at desc, id desc`,
    );
    expect(expected).toHaveLength(11);
    const read = (restricted: boolean) => (request: { limit: number }) =>
      projects.listPageForOrganization('org_a', 'usr_bob', { restricted }, request);
    // Each project comes with the person's own membership and pin.
    const all = await read(true)({ limit: 100 });
    expect(
      all.filter((row) => row.item.membership !== null).map((row) => row.item.project.id),
      // Changed at the same instant: the greater id first.
    ).toEqual([project('a', 1), project('a', 2)]);
    expect(all.filter((row) => row.item.pinned).map((row) => row.item.project.id)).toEqual([
      project('a', 3),
    ]);
    expect(all.every((row) => row.item.project.organizationId === 'org_a')).toBe(true);
    await expectListReadByPage({
      read: read(true),
      idOf: (entry) => entry.project.id,
      expected,
      remove: deleteProject,
    });
    await expect(
      projects.listPageForOrganization('org_x', 'usr_bob', { restricted: true }, { limit: 100 }),
    ).resolves.toEqual([]);
  });

  it('leaves the restricted projects the person is not in out of the query, when asked', async () => {
    // Restricted: 1, 5, 9. Bob is in the first of them.
    await join('usr_bob', [1, 2]);
    const expected = await idsOf(
      `select p.id from projects p
       where p.organization_id = 'org_a' and p.deleted_at is null
         and (p.visibility = 'organization' or exists (
           select from project_members m where m.project_id = p.id and m.account_id = 'usr_bob'))
       order by p.updated_at desc, p.id desc`,
    );
    expect(expected).toHaveLength(9);
    expect(expected).toContain(project('a', 1));
    expect(expected).not.toContain(project('a', 5));
    await expectListReadByPage({
      read: (request) =>
        projects.listPageForOrganization('org_a', 'usr_bob', { restricted: false }, request),
      idOf: (entry) => entry.project.id,
      expected,
      remove: deleteProject,
    });
  });

  it('reads the projects an account is a member of, in every organization or in one', async () => {
    await join('usr_gus', [0, 1, 3, 6, 7, 10]);
    await join('usr_bob', [0, 4]);
    const everywhere = await idsOf(
      `select p.id from projects p join project_members m on m.project_id = p.id
       where m.account_id = 'usr_gus' and p.deleted_at is null and p.application_id = $1
       order by p.updated_at desc, p.id desc`,
      [DEFAULT_APPLICATION_ID],
    );
    // Five in each organization of this application: the deleted one is left out.
    expect(everywhere).toHaveLength(10);
    await expectListReadByPage({
      read: (request) => projects.listPageForMember('usr_gus', {}, request),
      idOf: (entry) => entry.project.id,
      expected: everywhere,
      remove: async (id) => {
        await admin.pool.query(
          `delete from project_members where project_id = $1 and account_id = 'usr_gus'`,
          [id],
        );
      },
    });
    const inOne = everywhere.filter((id) => id.startsWith('prj_b_'));
    expect(inOne).toHaveLength(5);
    await expectListReadByPage({
      read: (request) =>
        projects.listPageForMember('usr_gus', { organizationId: 'org_b' }, request),
      idOf: (entry) => entry.project.id,
      expected: inOne,
      remove: deleteProject,
    });
    const mine = await projects.listPageForMember('usr_gus', {}, { limit: 100 });
    expect(mine.every((row) => row.item.membership?.accountId === 'usr_gus')).toBe(true);
    expect(mine.map((row) => row.item.project.organizationId)).not.toContain('org_x');
  });

  it('reads the members of a project', async () => {
    const target = Project.restore({
      id: project('a', 0),
      organizationId: 'org_a',
      name: 'Project 0',
      visibility: 'organization',
      externalReference: null,
      metadata: {},
      createdBy: 'usr_ada',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      deletedBy: null,
    });
    for (const place of PLACES) {
      for (const projectIndex of [0, 2]) {
        // oxlint-disable-next-line no-await-in-loop -- fixtures
        await admin.pool.query(
          `insert into project_members (id, project_id, organization_id, account_id, role_id, created_at, updated_at, application_id)
           select 'pmb_' || $1 || '_' || $2 || '_' || lpad((99 - g)::text, 2, '0'), $3, $4, 'usr_' || g, $5,
                  ('2026-10-01T08:00:00Z'::timestamptz + (g / 3) * interval '1 millisecond'
                    + case when g % 3 = 0 then interval '0' else interval '500 microseconds' end),
                  now(), $6
           from generate_series(0, 10) g`,
          [
            place.tag,
            String(projectIndex),
            project(place.tag, projectIndex),
            place.organizationId,
            EDITOR,
            place.application,
          ],
        );
      }
    }
    const expected = await idsOf(
      `select id from project_members where project_id = $1 order by created_at, id`,
      [target.id],
    );
    expect(expected).toHaveLength(11);
    expect((await members.list(target)).map((member) => member.id)).toEqual(expected);
    await expectListReadByPage({
      read: (request) => members.listPage(target, request),
      idOf: (member) => member.id,
      expected,
      remove: remove('project_members'),
    });
    const all = await members.listPage(target, { limit: 100 });
    expect(all.every((row) => row.item.toState().projectId === target.id)).toBe(true);
  });

  const invite = async (email: (index: number) => string) => {
    for (const place of PLACES) {
      for (const projectIndex of [0, 2]) {
        for (let index = 0; index < 6; index += 1) {
          // oxlint-disable-next-line no-await-in-loop -- fixtures
          await admin.pool.query(
            `insert into project_invitations (id, project_id, organization_id, email, role_id, token_hash, invited_by, status, expires_at, created_at, updated_at, application_id)
             values ($1, $2, $3, $4, $5, $6, 'usr_ada', $7, $8, $9, $9, $10)`,
            [
              `pin_${place.tag}_${projectIndex}_${suffix(index)}`,
              project(place.tag, projectIndex),
              place.organizationId,
              email(index),
              EDITOR,
              `hash_${place.tag}_${projectIndex}_${index}`,
              index === 4 ? 'declined' : 'pending',
              // Expired at the very instant asked about: no longer waiting.
              index === 2 ? now.toISOString() : '2026-10-12T00:00:00Z',
              instant(index),
              place.application,
            ],
          );
        }
      }
    }
  };

  it('reads the pending invitations of a project, expired ones included', async () => {
    await invite((index) => `p${index}@example.com`);
    const expected = await idsOf(
      `select id from project_invitations where project_id = $1 and status = 'pending' order by created_at, id`,
      [project('a', 0)],
    );
    expect(expected).toHaveLength(5);
    await expectListReadByPage({
      read: (request) => invitations.listPendingPage(project('a', 0), request),
      idOf: (invitation) => invitation.id,
      expected,
      remove: remove('project_invitations'),
    });
    await expect(invitations.listPendingPage(project('x', 0), { limit: 100 })).resolves.toEqual([]);
  });

  it('reads the project invitations waiting for an email address', async () => {
    // The same person is invited to seven projects of each place, another person to one.
    for (const place of PLACES) {
      for (let index = 0; index < 8; index += 1) {
        // oxlint-disable-next-line no-await-in-loop -- fixtures
        await admin.pool.query(
          `insert into project_invitations (id, project_id, organization_id, email, role_id, token_hash, invited_by, status, expires_at, created_at, updated_at, application_id)
           values ($1, $2, $3, $4, $5, $6, 'usr_ada', $7, $8, $9, $9, $10)`,
          [
            `pin_${place.tag}_${suffix(index)}`,
            project(place.tag, index),
            place.organizationId,
            index === 7 ? 'eve@example.com' : 'gus@example.com',
            EDITOR,
            `hash_${place.tag}_${index}`,
            index === 4 ? 'declined' : 'pending',
            index === 2 ? now.toISOString() : '2026-10-12T00:00:00Z',
            instant(index),
            place.application,
          ],
        );
      }
    }
    const expected = await idsOf(
      `select id from project_invitations
       where email = 'gus@example.com' and status = 'pending' and expires_at > $1 and application_id = $2
       order by created_at, id`,
      [now, DEFAULT_APPLICATION_ID],
    );
    // Five in each of the two organizations of this application.
    expect(expected).toHaveLength(10);
    await expectListReadByPage({
      read: (request) => invitations.listWaitingPageForEmail('gus@example.com', now, request),
      idOf: (invitation) => invitation.id,
      expected,
      remove: remove('project_invitations'),
    });
    const mine = await invitations.listWaitingPageForEmail('gus@example.com', now, { limit: 100 });
    expect(mine.every((row) => row.item.email === 'gus@example.com')).toBe(true);
  });

  it('reads the pending access requests of a project', async () => {
    for (const place of PLACES) {
      for (const projectIndex of [0, 2]) {
        // oxlint-disable-next-line no-await-in-loop -- fixtures
        await admin.pool.query(
          `insert into project_access_requests (id, project_id, organization_id, account_id, status, created_at, updated_at, application_id)
           select 'par_' || $1 || '_' || $2 || '_' || lpad((99 - g)::text, 2, '0'), $3, $4, 'usr_' || g,
                  case when g % 6 = 5 then 'refused' else 'pending' end,
                  ('2026-10-01T08:00:00Z'::timestamptz + (g / 3) * interval '1 millisecond'
                    + case when g % 3 = 0 then interval '0' else interval '500 microseconds' end),
                  now(), $5
           from generate_series(0, 11) g`,
          [
            place.tag,
            String(projectIndex),
            project(place.tag, projectIndex),
            place.organizationId,
            place.application,
          ],
        );
      }
    }
    const expected = await idsOf(
      `select id from project_access_requests where project_id = $1 and status = 'pending' order by created_at, id`,
      [project('a', 0)],
    );
    expect(expected).toHaveLength(10);
    await expectListReadByPage({
      read: (request) => accessRequests.listPendingPage(project('a', 0), request),
      idOf: (request) => request.id,
      expected,
      remove: remove('project_access_requests'),
    });
    await expect(accessRequests.listPendingPage(project('x', 0), { limit: 100 })).resolves.toEqual(
      [],
    );
  });
});
