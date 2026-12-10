import { describe, expect, it } from 'vitest';
import {
  AccessPendingError,
  AlreadyProjectMemberError,
  NotOrganizationMemberError,
  OrganizationNotFoundError,
  PermissionDeniedError,
  ProjectNotFoundError,
} from '../domain/errors.js';
import { AddProjectMember } from './add-project-member.js';
import { ChangeProjectMemberRole } from './change-project-member-role.js';
import { CreateProject } from './create-project.js';
import { DeleteProject } from './delete-project.js';
import { GetProject } from './get-project.js';
import { ListAdminProjects } from './list-admin-projects.js';
import { ListProjectMembers } from './list-project-members.js';
import { ListProjects } from './list-projects.js';
import { ListSharedProjects } from './list-shared-projects.js';
import { PinProject } from './pin-project.js';
import { ReleaseAccountPins } from './release-account-pins.js';
import { ProjectAccess } from './project-access.js';
import { ProjectMemberViews } from './project-member-views.js';
import { RemoveProjectMember } from './remove-project-member.js';
import {
  InMemoryOrganizationDirectory,
  InMemoryPeople,
  InMemoryPins,
  InMemoryProjectMembers,
  InMemoryProjects,
  InMemoryProjectSettings,
} from './testing.js';
import { ORGANIZATION_ROLES, PROJECT_ROLES } from './testing.constants.js';
import { UnpinProject } from './unpin-project.js';
import { UpdateProject } from './update-project.js';

// The first page of a list, as the API asks it by default.
const FIRST_PAGE = { limit: 100 };

const now = new Date('2026-10-05T10:00:00Z');
const clock = () => now;

function setup() {
  const people = new InMemoryPeople();
  people.add('ada', 'usr_ada');
  people.add('bob', 'usr_bob');
  people.add('gus', 'usr_gus');
  people.add('wait', 'usr_wait', false);
  const organizations = new InMemoryOrganizationDirectory();
  organizations.names.set('org_1', 'Acme');
  organizations.addMember('org_1', 'usr_ada', ORGANIZATION_ROLES.owner);
  organizations.addMember('org_1', 'usr_bob', ORGANIZATION_ROLES.member);
  const members = new InMemoryProjectMembers();
  const pins = new InMemoryPins();
  const projects = new InMemoryProjects(members, pins);
  const settings = new InMemoryProjectSettings();
  const access = new ProjectAccess(people, projects, organizations);
  const views = new ProjectMemberViews(organizations, people);
  return {
    organizations,
    projects,
    members,
    settings,
    create: new CreateProject(access, projects, settings, organizations, clock),
    get: new GetProject(access),
    list: new ListProjects(access, projects),
    shared: new ListSharedProjects(access, projects, organizations),
    update: new UpdateProject(access, projects, clock),
    remove: new DeleteProject(access, projects, clock),
    pin: new PinProject(access, pins, clock),
    unpin: new UnpinProject(access, pins),
    releasePins: new ReleaseAccountPins(pins),
    listMembers: new ListProjectMembers(access, members, views),
    addMember: new AddProjectMember(access, members, organizations, views, clock),
    changeRole: new ChangeProjectMemberRole(access, members, organizations, views, clock),
    removeMember: new RemoveProjectMember(access, members),
  };
}

describe('projects', () => {
  it('creates a project the creator keeps, visible to the organization by default', async () => {
    const context = setup();
    const created = await context.create.execute({
      sessionToken: 'bob',
      organizationId: 'org_1',
      name: 'Landing',
      externalReference: 'app_1',
    });
    expect(created).toMatchObject({
      organizationName: 'Acme',
      role: { id: PROJECT_ROLES.editor.id },
      pinned: false,
    });
    expect(created.project.toState()).toMatchObject({
      visibility: 'organization',
      externalReference: 'app_1',
    });
    expect(
      (await context.get.execute({ sessionToken: 'ada', projectId: created.project.id }))
        .permissions,
    ).toContain('project.delete');
    await expect(
      context.create.execute({ sessionToken: 'gus', organizationId: 'org_1', name: 'X' }),
    ).rejects.toThrow(OrganizationNotFoundError);
    await expect(
      context.list.execute({ sessionToken: 'wait', organizationId: 'org_1', page: FIRST_PAGE }),
    ).rejects.toThrow(AccessPendingError);
  });

  it('hides restricted projects from members who are not in them', async () => {
    const context = setup();
    context.settings.state.defaultVisibility = 'restricted';
    const secret = await context.create.execute({
      sessionToken: 'ada',
      organizationId: 'org_1',
      name: 'Secret',
    });
    const projectId = secret.project.id;
    await expect(context.get.execute({ sessionToken: 'bob', projectId })).rejects.toThrow(
      ProjectNotFoundError,
    );
    expect(
      (
        await context.list.execute({
          sessionToken: 'bob',
          organizationId: 'org_1',
          page: FIRST_PAGE,
        })
      ).items,
    ).toEqual([]);

    const added = await context.addMember.execute({
      sessionToken: 'ada',
      projectId,
      accountId: 'usr_bob',
      roleId: PROJECT_ROLES.viewer.id,
    });
    expect(added).toMatchObject({ organizationMember: true, profile: { firstName: 'Bob' } });
    expect((await context.get.execute({ sessionToken: 'bob', projectId })).permissions).toEqual([
      'project.edit',
      'project.view',
    ]);
    await expect(
      context.addMember.execute({
        sessionToken: 'ada',
        projectId,
        accountId: 'usr_bob',
        roleId: PROJECT_ROLES.viewer.id,
      }),
    ).rejects.toThrow(AlreadyProjectMemberError);
    await expect(
      context.addMember.execute({
        sessionToken: 'ada',
        projectId,
        accountId: 'usr_gus',
        roleId: PROJECT_ROLES.viewer.id,
      }),
    ).rejects.toThrow(NotOrganizationMemberError);
  });

  it('hides an organization from a person who is neither member nor guest', async () => {
    const context = setup();
    await context.create.execute({ sessionToken: 'ada', organizationId: 'org_1', name: 'Secret' });
    await expect(
      context.list.execute({ sessionToken: 'gus', organizationId: 'org_1', page: FIRST_PAGE }),
    ).rejects.toThrow(OrganizationNotFoundError);
  });

  it('lets guests see only the projects shared with them', async () => {
    const context = setup();
    const shared = await context.create.execute({
      sessionToken: 'ada',
      organizationId: 'org_1',
      name: 'Shared',
    });
    await context.create.execute({ sessionToken: 'ada', organizationId: 'org_1', name: 'Other' });
    // Guests join through project invitations: added directly here.
    context.members.rows.set('pmb_gus', {
      id: 'pmb_gus',
      projectId: shared.project.id,
      organizationId: 'org_1',
      accountId: 'usr_gus',
      roleId: PROJECT_ROLES.viewer.id,
      createdAt: now,
      updatedAt: now,
    });
    expect(
      (
        await context.list.execute({
          sessionToken: 'gus',
          organizationId: 'org_1',
          page: FIRST_PAGE,
        })
      ).items.map((view) => view.project.id),
    ).toEqual([shared.project.id]);
    expect(
      (await context.shared.execute({ sessionToken: 'gus', page: FIRST_PAGE })).items.map(
        (view) => view.project.id,
      ),
    ).toEqual([shared.project.id]);
    expect((await context.shared.execute({ sessionToken: 'bob', page: FIRST_PAGE })).items).toEqual(
      [],
    );
    const { items: members } = await context.listMembers.execute({
      sessionToken: 'gus',
      projectId: shared.project.id,
      page: FIRST_PAGE,
    });
    expect(members.map((member) => [member.profile?.firstName, member.organizationMember])).toEqual(
      [
        ['Ada', true],
        ['Gus', false],
      ],
    );
  });

  it('checks permissions to edit, share, delete and remove', async () => {
    const context = setup();
    const created = await context.create.execute({
      sessionToken: 'ada',
      organizationId: 'org_1',
      name: 'App',
    });
    const projectId = created.project.id;
    const renamed = await context.update.execute({
      sessionToken: 'bob',
      projectId,
      changes: { name: 'App 2' },
    });
    expect(renamed.project.toState().name).toBe('App 2');
    await expect(
      context.update.execute({
        sessionToken: 'bob',
        projectId,
        changes: { visibility: 'restricted' },
      }),
    ).rejects.toThrow(PermissionDeniedError);
    await expect(context.remove.execute({ sessionToken: 'bob', projectId })).rejects.toThrow(
      PermissionDeniedError,
    );

    const [adaMember] = (
      await context.listMembers.execute({ sessionToken: 'ada', projectId, page: FIRST_PAGE })
    ).items;
    await expect(
      context.removeMember.execute({
        sessionToken: 'bob',
        projectId,
        memberId: adaMember!.member.id,
      }),
    ).rejects.toThrow(PermissionDeniedError);
    const changed = await context.changeRole.execute({
      sessionToken: 'ada',
      projectId,
      memberId: adaMember!.member.id,
      roleId: PROJECT_ROLES.viewer.id,
    });
    expect(changed.role.id).toBe(PROJECT_ROLES.viewer.id);
    await context.removeMember.execute({
      sessionToken: 'ada',
      projectId,
      memberId: adaMember!.member.id,
    });

    await context.remove.execute({ sessionToken: 'ada', projectId });
    await expect(context.get.execute({ sessionToken: 'ada', projectId })).rejects.toThrow(
      ProjectNotFoundError,
    );
    expect(context.projects.rows.get(projectId)).toMatchObject({ deletedBy: 'usr_ada' });
  });

  it('pins per person', async () => {
    const context = setup();
    const created = await context.create.execute({
      sessionToken: 'ada',
      organizationId: 'org_1',
      name: 'App',
    });
    const projectId = created.project.id;
    await context.pin.execute({ sessionToken: 'bob', projectId });
    expect((await context.get.execute({ sessionToken: 'bob', projectId })).pinned).toBe(true);
    expect((await context.get.execute({ sessionToken: 'ada', projectId })).pinned).toBe(false);
    await context.unpin.execute({ sessionToken: 'bob', projectId });
    expect((await context.get.execute({ sessionToken: 'bob', projectId })).pinned).toBe(false);
  });

  it("removes every pin of an account that is deleted, and nobody else's (#408)", async () => {
    const context = setup();
    const create = (name: string) =>
      context.create.execute({ sessionToken: 'ada', organizationId: 'org_1', name });
    const [app, site] = [(await create('App')).project.id, (await create('Site')).project.id];
    await context.pin.execute({ sessionToken: 'bob', projectId: app });
    await context.pin.execute({ sessionToken: 'bob', projectId: site });
    await context.pin.execute({ sessionToken: 'ada', projectId: app });

    await context.releasePins.execute('usr_bob');
    // Again, as when the account's deletion is retried.
    await context.releasePins.execute('usr_bob');

    const pinned = async (sessionToken: string, projectId: string) =>
      (await context.get.execute({ sessionToken, projectId })).pinned;
    expect([await pinned('bob', app), await pinned('bob', site)]).toEqual([false, false]);
    expect(await pinned('ada', app)).toBe(true);
  });

  it('hides the projects of a deleted organization', async () => {
    const context = setup();
    const created = await context.create.execute({
      sessionToken: 'ada',
      organizationId: 'org_1',
      name: 'App',
    });
    context.organizations.names.delete('org_1');
    await expect(
      context.get.execute({ sessionToken: 'ada', projectId: created.project.id }),
    ).rejects.toThrow(ProjectNotFoundError);
  });
});

describe('ListAdminProjects', () => {
  it('pages the projects of an organization by id, without deleted ones', async () => {
    const context = setup();
    const ids: string[] = [];
    for (const name of ['A', 'B', 'C']) {
      // oxlint-disable-next-line no-await-in-loop
      const created = await context.create.execute({
        sessionToken: 'ada',
        organizationId: 'org_1',
        name,
      });
      ids.push(created.project.id);
    }
    await context.remove.execute({ sessionToken: 'ada', projectId: ids[1]! });
    const live = [ids[0]!, ids[2]!].toSorted();
    const list = new ListAdminProjects(context.organizations, context.projects);

    const first = await list.execute('org_1', { limit: 1 });
    expect(first.items.map((project) => project.id)).toEqual([live[0]]);
    expect(first.nextCursor).toBe(live[0]);
    const second = await list.execute('org_1', { limit: 1, after: first.nextCursor! });
    expect(second.items.map((project) => project.id)).toEqual([live[1]]);
    expect(second.nextCursor).toBeNull();
  });

  it('does not find an organization without members', async () => {
    const context = setup();
    const list = new ListAdminProjects(context.organizations, context.projects);
    await expect(list.execute('org_unknown', { limit: 5 })).rejects.toBeInstanceOf(
      OrganizationNotFoundError,
    );
  });
});
