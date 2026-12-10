import { PAGE_FILL_ROUNDS, type PageKey, type PageRequest, type PageSlice } from '@pilo/pagination';
import { describe, expect, it, vi } from 'vitest';
import { OrganizationNotFoundError } from '../domain/errors.js';
import { ProjectAccessRequest } from '../domain/project-access-request.js';
import { ProjectInvitation } from '../domain/project-invitation.js';
import { ProjectMember } from '../domain/project-member.js';
import { Project } from '../domain/project.js';
import type { ProjectVisibility } from '../domain/projects.types.js';
import { ListMyProjectInvitations } from './list-my-project-invitations.js';
import { ListProjectAccessRequests } from './list-project-access-requests.js';
import { ListProjectInvitations } from './list-project-invitations.js';
import { ListProjectMembers } from './list-project-members.js';
import { ListProjects } from './list-projects.js';
import { ListSharedProjects } from './list-shared-projects.js';
import { ProjectAccess } from './project-access.js';
import { ProjectInvitationViews } from './project-invitation-views.js';
import { ProjectMemberViews } from './project-member-views.js';
import {
  InMemoryOrganizationDirectory,
  InMemoryPeople,
  InMemoryPins,
  InMemoryProjectAccessRequests,
  InMemoryProjectInvitations,
  InMemoryProjectMembers,
  InMemoryProjects,
} from './testing.js';
import { ORGANIZATION_ROLES, PROJECT_ROLES } from './testing.constants.js';

const start = new Date('2026-10-05T10:00:00Z');
const at = (minutes: number) => new Date(start.getTime() + minutes * 60_000);
const clock = () => at(600);
const number = (index: number) => String(index).padStart(3, '0');

// Ada owns the organization, Bob is a member of it, Gus is a guest of some of its projects.
function setup() {
  const people = new InMemoryPeople();
  people.add('ada', 'usr_ada');
  people.add('bob', 'usr_bob');
  people.add('gus', 'usr_gus');
  const organizations = new InMemoryOrganizationDirectory();
  organizations.names.set('org_1', 'Acme');
  organizations.addMember('org_1', 'usr_ada', ORGANIZATION_ROLES.owner);
  organizations.addMember('org_1', 'usr_bob', ORGANIZATION_ROLES.member);
  const members = new InMemoryProjectMembers();
  const projects = new InMemoryProjects(members, new InMemoryPins());
  const invitations = new InMemoryProjectInvitations(members);
  const requests = new InMemoryProjectAccessRequests(members);
  const access = new ProjectAccess(people, projects, organizations);
  // A project changed `minutes` after the start: the later, the earlier in the list.
  const project = (
    id: string,
    minutes: number,
    visibility: ProjectVisibility = 'organization',
    organizationId = 'org_1',
  ) => {
    projects.rows.set(
      id,
      Project.create({
        id,
        organizationId,
        name: id,
        visibility,
        createdBy: 'usr_ada',
        now: at(minutes),
      }).toState(),
    );
  };
  const join = (projectId: string, accountId: string, minutes = 0) => {
    const id = `pmb_${projectId}_${accountId}`;
    members.rows.set(
      id,
      ProjectMember.create({
        id,
        projectId,
        organizationId: projects.rows.get(projectId)?.organizationId ?? 'org_1',
        accountId,
        roleId: PROJECT_ROLES.viewer.id,
        now: at(minutes),
      }).toState(),
    );
  };
  return {
    people,
    organizations,
    projects,
    members,
    invitations,
    requests,
    project,
    join,
    list: new ListProjects(access, projects),
    shared: new ListSharedProjects(access, projects, organizations),
    listMembers: new ListProjectMembers(
      access,
      members,
      new ProjectMemberViews(organizations, people),
    ),
    listInvitations: new ListProjectInvitations(
      access,
      invitations,
      new ProjectInvitationViews(projects, organizations, people),
      clock,
    ),
    listMine: new ListMyProjectInvitations(
      access,
      invitations,
      new ProjectInvitationViews(projects, organizations, people),
      clock,
    ),
    listRequests: new ListProjectAccessRequests(access, requests, people),
  };
}

// Every page of a list, following the cursors as the API hands them to the use case.
async function walk<T>(
  read: (page: PageRequest) => Promise<PageSlice<T>>,
  limit: number,
): Promise<T[][]> {
  const pages: T[][] = [];
  let next: PageKey | null = null;
  do {
    // oxlint-disable-next-line no-await-in-loop -- a page is asked with the previous one's cursor
    const page: PageSlice<T> = await read(next ? { limit, after: { key: next } } : { limit });
    pages.push(page.items);
    next = page.next;
  } while (next !== null);
  return pages;
}

describe('project lists, one page at a time', () => {
  it('pages the projects of an organization, most recently changed first', async () => {
    const context = setup();
    for (let index = 0; index < 12; index += 1) {
      context.project(`prj_${number(index)}`, index);
    }
    const page = await context.list.execute({
      sessionToken: 'ada',
      organizationId: 'org_1',
      page: { limit: 5 },
    });
    expect(page.items.map((view) => view.project.id)).toEqual([
      'prj_011',
      'prj_010',
      'prj_009',
      'prj_008',
      'prj_007',
    ]);
    // The limit reached the query.
    expect(context.projects.lastPageRequest).toEqual({ limit: 5, after: undefined });
    const pages = await walk(
      (request) =>
        context.list.execute({ sessionToken: 'ada', organizationId: 'org_1', page: request }),
      5,
    );
    expect(pages.map((items) => items.length)).toEqual([5, 5, 2]);
    expect(pages.flat().map((view) => view.project.id)).toEqual(
      Array.from({ length: 12 }, (_, index) => `prj_${number(11 - index)}`),
    );
    // A cursor of the API 0.4.0 names a project.
    const old = await context.list.execute({
      sessionToken: 'ada',
      organizationId: 'org_1',
      page: { limit: 2, after: { id: 'prj_009', rank: 2 } },
    });
    expect(old.items.map((view) => view.project.id)).toEqual(['prj_008', 'prj_007']);
  });

  it('fills the pages of a member with the projects they see, restricted ones left out', async () => {
    const context = setup();
    // Two projects in three are restricted; Bob is in one of those.
    for (let index = 0; index < 30; index += 1) {
      context.project(
        `prj_${number(index)}`,
        index,
        index % 3 === 0 ? 'organization' : 'restricted',
      );
    }
    context.join('prj_004', 'usr_bob');
    const visible = [27, 24, 21, 18, 15, 12, 9, 6, 4, 3, 0].map((index) => `prj_${number(index)}`);
    const pages = await walk(
      (page) => context.list.execute({ sessionToken: 'bob', organizationId: 'org_1', page }),
      4,
    );
    expect(pages.map((items) => items.length)).toEqual([4, 4, 3]);
    expect(pages.flat().map((view) => view.project.id)).toEqual(visible);
    // The owner sees every project.
    const all = await context.list.execute({
      sessionToken: 'ada',
      organizationId: 'org_1',
      page: { limit: 100 },
    });
    expect(all.items).toHaveLength(30);
  });

  it('shows a guest only the projects shared with them, and the organization only then', async () => {
    const context = setup();
    for (let index = 0; index < 9; index += 1) {
      context.project(`prj_${number(index)}`, index, 'restricted');
    }
    const asGus = (page: PageRequest) =>
      context.list.execute({ sessionToken: 'gus', organizationId: 'org_1', page });
    // Neither member nor guest: the organization is not found, with or without a cursor.
    await expect(asGus({ limit: 2 })).rejects.toThrow(OrganizationNotFoundError);
    await expect(asGus({ limit: 2, after: { id: 'prj_003', rank: 1 } })).rejects.toThrow(
      OrganizationNotFoundError,
    );
    for (const index of [1, 3, 4, 7]) {
      context.join(`prj_${number(index)}`, 'usr_gus');
    }
    const pages = await walk(asGus, 3);
    expect(pages.map((items) => items.map((view) => view.project.id))).toEqual([
      ['prj_007', 'prj_004', 'prj_003'],
      ['prj_001'],
    ]);
    // Past their last project the page is empty: the organization is still theirs to see.
    const last = pages.flat().at(-1)!;
    await expect(asGus({ limit: 3, after: { id: last.project.id, rank: 3 } })).resolves.toEqual({
      items: [],
      next: null,
    });
  });

  it('fills the pages of shared projects past the projects of the person’s own organizations', async () => {
    const context = setup();
    context.organizations.names.set('org_2', 'Partner');
    const membership = vi.spyOn(context.organizations, 'membership');
    // Bob is a project member everywhere: in his own organization, and as a guest of another.
    for (let index = 0; index < 40; index += 1) {
      const guest = index % 5 === 0;
      context.project(`prj_${number(index)}`, index, 'restricted', guest ? 'org_2' : 'org_1');
      context.join(`prj_${number(index)}`, 'usr_bob');
    }
    const pages = await walk((page) => context.shared.execute({ sessionToken: 'bob', page }), 3);
    expect(pages.map((items) => items.length)).toEqual([3, 3, 2]);
    expect(pages.flat().map((view) => view.project.id)).toEqual(
      [35, 30, 25, 20, 15, 10, 5, 0].map((index) => `prj_${number(index)}`),
    );
    expect(context.projects.lastPageRequest?.limit).toBe(3);
    // Each organization is asked about once per page, however many queries fill it.
    expect(membership.mock.calls.length).toBeLessThanOrEqual(pages.length * 2);
  });

  it('answers a shorter page with its cursor rather than read a long list to the end', async () => {
    const context = setup();
    context.organizations.names.set('org_2', 'Partner');
    // Hundreds of projects of Bob's own organization, then one shared with him as a guest.
    for (let index = 1; index <= 300; index += 1) {
      context.project(`prj_${number(index)}`, index, 'restricted');
      context.join(`prj_${number(index)}`, 'usr_bob');
    }
    context.project('prj_000', 0, 'restricted', 'org_2');
    context.join('prj_000', 'usr_bob');
    const read = vi.spyOn(context.projects, 'listPageForMember');
    const first = await context.shared.execute({ sessionToken: 'bob', page: { limit: 2 } });
    expect(first.items).toEqual([]);
    expect(first.next).not.toBeNull();
    expect(read).toHaveBeenCalledTimes(PAGE_FILL_ROUNDS);
    // A caller that follows the cursors still reaches it.
    const pages = await walk((page) => context.shared.execute({ sessionToken: 'bob', page }), 2);
    expect(pages.flat().map((view) => view.project.id)).toEqual(['prj_000']);
  });

  it('pages the members, the invitations and the access requests of a project', async () => {
    const context = setup();
    context.project('prj_main', 0);
    for (let index = 0; index < 11; index += 1) {
      context.people.add(`p${index}`, `usr_${number(index)}`);
      context.join('prj_main', `usr_${number(index)}`, index);
      const invitation = ProjectInvitation.issue({
        id: `pin_${number(index)}`,
        projectId: 'prj_main',
        organizationId: 'org_1',
        email: `guest${index}@example.com`,
        roleId: PROJECT_ROLES.viewer.id,
        tokenHash: `hash_${index}`,
        invitedBy: 'usr_ada',
        now: at(index),
      });
      context.invitations.rows.set(invitation.id, invitation.toState());
      const request = ProjectAccessRequest.create({
        id: `par_${number(index)}`,
        projectId: 'prj_main',
        organizationId: 'org_1',
        accountId: `usr_asking_${index}`,
        now: at(index),
      });
      context.requests.rows.set(request.id, request.toState());
    }
    const whole = vi.spyOn(context.members, 'list');
    const input = { sessionToken: 'ada', projectId: 'prj_main' };
    const members = await walk((page) => context.listMembers.execute({ ...input, page }), 4);
    expect(members.map((items) => items.length)).toEqual([4, 4, 3]);
    expect(members.flat().map((view) => view.member.accountId)).toEqual(
      Array.from({ length: 11 }, (_, index) => `usr_${number(index)}`),
    );
    expect(context.members.lastPageRequest?.limit).toBe(4);
    expect(whole).not.toHaveBeenCalled();

    const invitations = await walk(
      (page) => context.listInvitations.execute({ ...input, page }),
      4,
    );
    expect(invitations.flat().map((view) => view.invitation.id)).toEqual(
      Array.from({ length: 11 }, (_, index) => `pin_${number(index)}`),
    );
    expect(context.invitations.lastPageRequest?.limit).toBe(4);

    const requests = await walk((page) => context.listRequests.execute({ ...input, page }), 4);
    expect(requests.flat().map((view) => view.request.id)).toEqual(
      Array.from({ length: 11 }, (_, index) => `par_${number(index)}`),
    );
    expect(context.requests.lastPageRequest?.limit).toBe(4);
  });

  it('fills the pages of a person’s project invitations with those they can still answer', async () => {
    const context = setup();
    for (let index = 0; index < 9; index += 1) {
      context.project(`prj_${number(index)}`, index);
      const invitation = ProjectInvitation.issue({
        id: `pin_${number(index)}`,
        projectId: `prj_${number(index)}`,
        organizationId: 'org_1',
        email: 'gus@example.com',
        roleId: PROJECT_ROLES.viewer.id,
        tokenHash: `hash_${index}`,
        invitedBy: 'usr_ada',
        now: at(index),
      });
      context.invitations.rows.set(invitation.id, invitation.toState());
    }
    // Two projects were deleted since, and one invitation expired: neither is listed.
    for (const id of ['prj_001', 'prj_002']) {
      context.projects.rows.set(id, { ...context.projects.rows.get(id)!, deletedAt: at(30) });
    }
    context.invitations.rows.set('pin_004', {
      ...context.invitations.rows.get('pin_004')!,
      expiresAt: at(599),
    });
    const pages = await walk((page) => context.listMine.execute({ sessionToken: 'gus', page }), 2);
    expect(pages.map((items) => items.map((view) => view.invitation.id))).toEqual([
      ['pin_000', 'pin_003'],
      ['pin_005', 'pin_006'],
      ['pin_007', 'pin_008'],
    ]);
  });
});
