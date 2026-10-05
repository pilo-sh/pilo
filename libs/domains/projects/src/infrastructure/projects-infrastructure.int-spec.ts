import { createDatabaseConnection, withTenantContext } from '@pilo-platform/database';
import { testDatabaseUrl, truncateAllTables } from '@pilo-platform/testing';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ProjectMember } from '../domain/project-member.js';
import { Project } from '../domain/project.js';
import { PostgresProjectMemberRepository } from './postgres-project-member.repository.js';
import { PostgresProjectPinRepository } from './postgres-project-pin.repository.js';
import { PostgresProjectRepository } from './postgres-project.repository.js';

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
  const admin = createDatabaseConnection({ url: testDatabaseUrl(), poolMax: 2 });
  const restrictedPool = new Pool({ connectionString: testDatabaseUrl(), max: 2 });
  restrictedPool.on('connect', (client) => {
    void client.query(`set role ${APP_ROLE}`);
  });
  const db = drizzle({ client: restrictedPool });
  const projects = new PostgresProjectRepository(db);
  const members = new PostgresProjectMemberRepository(db);
  const pins = new PostgresProjectPinRepository(db);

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
      (await projects.listForOrganization('org_a', 'usr_bob'))
        .map((entry) => entry.project.id)
        .toSorted(),
    ).toEqual(['prj_secret', 'prj_shared']);
    expect((await projects.listForMember('usr_gus')).map((entry) => entry.project.id)).toEqual([
      'prj_secret',
    ]);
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
    expect(await projects.listForOrganization('org_a', 'usr_ada')).toEqual([]);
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
    await expect(admin.pool.query(`delete from roles where id = 'rol_custom'`)).rejects.toThrow(
      /project_members_role_fk/,
    );
  });
});
