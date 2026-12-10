import {
  createDatabaseConnection,
  withTenantContext,
  DEFAULT_APPLICATION_ID,
} from '@pilo/database';
import { testDatabaseUrl, truncateAllTables } from '@pilo/testing';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ProjectAccessRequest } from '../domain/project-access-request.js';
import { ProjectInvitation } from '../domain/project-invitation.js';
import { ProjectMember } from '../domain/project-member.js';
import { Project } from '../domain/project.js';
import { PostgresProjectAccessRequestRepository } from './postgres-project-access-request.repository.js';
import { PostgresProjectInvitationRepository } from './postgres-project-invitation.repository.js';
import { PostgresProjectMemberRepository } from './postgres-project-member.repository.js';
import { PostgresProjectPinRepository } from './postgres-project-pin.repository.js';
import { PostgresProjectRepository } from './postgres-project.repository.js';

// The first page of a list, as the API asks it by default.
const FIRST_PAGE = { limit: 100 };

const now = new Date('2026-10-05T10:00:00.000Z');
// Like the API's database user in production: neither superuser nor BYPASSRLS.
const APP_ROLE = 'platform_rls_test';
const EDITOR = 'rol_builtin_editor';

function projectOf(
  suffix: string,
  organizationId: string,
  visibility: 'organization' | 'restricted',
) {
  const project = Project.create({
    id: `prj_${suffix}`,
    organizationId,
    name: suffix,
    visibility,
    createdBy: 'usr_ada',
    now: new Date(now.getTime() + suffix.length * 1000),
  });
  const creator = ProjectMember.create({
    id: `pmb_${suffix}`,
    projectId: project.id,
    organizationId,
    accountId: 'usr_ada',
    roleId: EDITOR,
    now,
  });
  return { project, creator };
}

describe('projects persistence', () => {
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
  // Project events as the bridge receives them, with the tenant the transaction runs in.
  const reported: { type: string; data: Record<string, unknown>; organization: unknown }[] = [];
  const projects = new PostgresProjectRepository(db, {
    record: async (tx, events) => {
      const { rows } = await tx.execute(
        "select current_setting('app.organization_id', true) as id",
      );
      for (const event of events) {
        reported.push({ type: event.type, data: event.data, organization: rows[0]?.['id'] });
      }
    },
  });
  const members = new PostgresProjectMemberRepository(db);
  const pins = new PostgresProjectPinRepository(db);
  const invitations = new PostgresProjectInvitationRepository(db);
  const accessRequests = new PostgresProjectAccessRequestRepository(db);
  // Every pin, whoever it belongs to.
  const stored = async () =>
    (
      await admin.pool.query(
        'select account_id, project_id from project_pins order by account_id, project_id',
      )
    ).rows;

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
    reported.length = 0;
    await truncateAllTables(admin.pool);
  });
  afterAll(async () => {
    await restrictedPool.end();
    await admin.pool.end();
  });

  it('isolates projects by organization, project and member', async () => {
    const shared = projectOf('shared', 'org_a', 'organization');
    const secret = projectOf('secret', 'org_a', 'restricted');
    const other = projectOf('other', 'org_b', 'organization');
    for (const { project, creator } of [shared, secret, other]) {
      await projects.create(project, creator);
    }
    const guest = ProjectMember.create({
      id: 'pmb_gus',
      projectId: 'prj_secret',
      organizationId: 'org_a',
      accountId: 'usr_gus',
      roleId: 'rol_builtin_viewer',
      now,
    });
    await expect(members.insert(secret.project, guest)).resolves.toBe(true);
    await expect(members.insert(secret.project, guest)).resolves.toBe(false);

    const { rows } = await restrictedPool.query('select id from projects');
    expect(rows).toEqual([]);
    expect(
      (await projects.listPageForOrganization('org_a', 'usr_bob', { restricted: true }, FIRST_PAGE))
        .map((entry) => entry.item.project.id)
        .toSorted(),
    ).toEqual(['prj_secret', 'prj_shared']);
    expect(
      (await projects.listPageForMember('usr_gus', {}, FIRST_PAGE)).map(
        (entry) => entry.item.project.id,
      ),
    ).toEqual(['prj_secret']);
    const entry = await projects.findEntry('prj_secret', 'usr_gus');
    expect(entry?.membership?.id).toBe('pmb_gus');
    expect((await members.list(secret.project)).map((member) => member.id).toSorted()).toEqual([
      'pmb_gus',
      'pmb_secret',
    ]);
    // A guest's account context only reaches their own project.
    const visible = await withTenantContext(db, { accountId: 'usr_gus' }, async (tx) => {
      const result = await tx.execute('select id from projects');
      return result.rows;
    });
    expect(visible).toEqual([{ id: 'prj_secret' }]);
  });

  it("removes every pin of an account, and nobody else's (#408)", async () => {
    const [app, site] = [
      projectOf('app', 'org_a', 'organization'),
      projectOf('site', 'org_b', 'restricted'),
    ];
    await projects.create(app.project, app.creator);
    await projects.create(site.project, site.creator);
    await pins.pin('usr_bob', app.project.id, now);
    await pins.pin('usr_bob', site.project.id, now);
    await pins.pin('usr_ada', app.project.id, now);

    await pins.unpinAll('usr_bob');
    expect(await stored()).toEqual([{ account_id: 'usr_ada', project_id: app.project.id }]);
    // Again, as when the account's deletion is retried; and an account without any pin.
    await pins.unpinAll('usr_bob');
    await pins.unpinAll('usr_nobody');
    expect(await stored()).toEqual([{ account_id: 'usr_ada', project_id: app.project.id }]);
  });

  it('keeps pins personal and hides deleted projects', async () => {
    const { project, creator } = projectOf('app', 'org_a', 'organization');
    await projects.create(project, creator);
    await pins.pin('usr_bob', project.id, now);
    await pins.pin('usr_bob', project.id, now);
    expect((await projects.findEntry(project.id, 'usr_bob'))?.pinned).toBe(true);
    expect((await projects.findEntry(project.id, 'usr_ada'))?.pinned).toBe(false);
    await pins.unpin('usr_bob', project.id);
    expect((await projects.findEntry(project.id, 'usr_bob'))?.pinned).toBe(false);

    project.delete('usr_ada', now);
    await projects.save(project);
    await expect(projects.findEntry(project.id, 'usr_ada')).resolves.toBeNull();
    expect(
      await projects.listPageForOrganization('org_a', 'usr_ada', { restricted: true }, FIRST_PAGE),
    ).toEqual([]);

    // Its creation and deletion were reported once each, in its organization's transaction.
    await projects.save(project);
    expect(reported).toEqual([
      {
        type: 'project.created',
        data: { organizationId: 'org_a', projectId: project.id, createdBy: 'usr_ada' },
        organization: 'org_a',
      },
      {
        type: 'project.deleted',
        data: { organizationId: 'org_a', projectId: project.id, deletedBy: 'usr_ada' },
        organization: 'org_a',
      },
    ]);
  });

  it('protects project roles still assigned', async () => {
    await admin.pool.query(
      `insert into roles (id, name, scope, permissions, created_at, updated_at)
       values ('rol_custom', 'Client', 'project', '{project.view}', now(), now())`,
    );
    const { project, creator } = projectOf('app', 'org_a', 'organization');
    await projects.create(project, creator);
    const client = ProjectMember.create({
      id: 'pmb_client',
      projectId: project.id,
      organizationId: 'org_a',
      accountId: 'usr_cli',
      roleId: 'rol_custom',
      now,
    });
    await members.insert(project, client);
    // The admin's member counts read every organization's projects (#219); a plain read sees none.
    await expect(members.countByRole()).resolves.toEqual(
      expect.arrayContaining([{ roleId: 'rol_custom', members: 1 }]),
    );
    expect((await restrictedPool.query('select id from project_members')).rows).toEqual([]);
    await expect(admin.pool.query(`delete from roles where id = 'rol_custom'`)).rejects.toThrow(
      /project_members_role_fk/,
    );
  });

  it('lets invitees reach a project invitation only through its token or their email', async () => {
    const { project, creator } = projectOf('app', 'org_a', 'restricted');
    await projects.create(project, creator);
    const issue = (email: string, tokenHash: string) =>
      ProjectInvitation.issue({
        id: `pinv_${tokenHash}`,
        projectId: project.id,
        organizationId: 'org_a',
        email,
        roleId: 'rol_builtin_viewer',
        tokenHash,
        invitedBy: 'usr_ada',
        now,
      });
    await expect(invitations.insert(issue('gus@example.com', 'h1'))).resolves.toBe('saved');
    await expect(invitations.insert(issue('gus@example.com', 'h2'))).resolves.toBe(
      'pending_exists',
    );
    expect((await invitations.findByTokenHash('h1'))?.email).toBe('gus@example.com');
    expect(
      await invitations.listWaitingPageForEmail('gus@example.com', now, FIRST_PAGE),
    ).toHaveLength(1);
    const visible = await withTenantContext(db, { tokenHash: 'h1' }, async (tx) => {
      const result = await tx.execute('select id from projects');
      return result.rows;
    });
    expect(visible).toEqual([{ id: project.id }]);
    const { rows } = await restrictedPool.query('select id from project_invitations');
    expect(rows).toEqual([]);

    const invitation = await invitations.findByTokenHash('h1');
    invitation!.accept('usr_gus', now);
    const guest = ProjectMember.create({
      id: 'pmb_gus',
      projectId: project.id,
      organizationId: 'org_a',
      accountId: 'usr_gus',
      roleId: 'rol_builtin_viewer',
      now,
    });
    await expect(invitations.accept(invitation!, guest)).resolves.toBe(true);
    expect(
      (await projects.listPageForMember('usr_gus', {}, FIRST_PAGE)).map(
        (entry) => entry.item.project.id,
      ),
    ).toEqual([project.id]);
  });

  it('lets requesters write and read only their own project access requests', async () => {
    const { project, creator } = projectOf('app', 'org_a', 'restricted');
    await projects.create(project, creator);
    await expect(projects.findById(project.id)).resolves.not.toBeNull();
    const request = (id: string) =>
      ProjectAccessRequest.create({
        id,
        projectId: project.id,
        organizationId: 'org_a',
        accountId: 'usr_bob',
        now,
      });
    await expect(accessRequests.insert(request('pacr_1'))).resolves.toBe('saved');
    await expect(accessRequests.insert(request('pacr_2'))).resolves.toBe('pending_exists');
    expect((await accessRequests.findOwn('usr_bob', 'pacr_1'))?.id).toBe('pacr_1');
    await expect(accessRequests.findOwn('usr_eve', 'pacr_1')).resolves.toBeNull();
    const pending = await accessRequests.findById(project.id, 'pacr_1');
    pending!.accept('rol_builtin_viewer', 'usr_ada', now);
    const member = ProjectMember.create({
      id: 'pmb_bob',
      projectId: project.id,
      organizationId: 'org_a',
      accountId: 'usr_bob',
      roleId: 'rol_builtin_viewer',
      now,
    });
    await expect(accessRequests.accept(pending!, member)).resolves.toBe(true);
    await expect(accessRequests.findPending(project.id, 'usr_bob')).resolves.toBeNull();
  });
});
