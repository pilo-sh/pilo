import type { PageKey, PageRequest, PageSlice } from '@pilo/pagination';
import { describe, expect, it, vi } from 'vitest';
import { AccessRequest } from '../domain/access-request.js';
import { Invitation } from '../domain/invitation.js';
import { Membership } from '../domain/membership.js';
import { Organization } from '../domain/organization.js';
import { BUILT_IN_ROLE_IDS } from '../domain/organizations.constants.js';
import { InvitationViews } from './invitation-views.js';
import { ListAccessRequests } from './list-access-requests.js';
import { ListAccountOrganizations } from './list-account-organizations.js';
import { ListInvitations } from './list-invitations.js';
import { ListMembers } from './list-members.js';
import { ListMyInvitations } from './list-my-invitations.js';
import { ListMyOrganizations } from './list-my-organizations.js';
import { OrganizationAccess } from './organization-access.js';
import { ReadOrganizationDirectory } from './read-organization-directory.js';
import {
  InMemoryAccessRequests,
  InMemoryInvitations,
  InMemoryMemberships,
  InMemoryOrganizations,
  InMemoryOrganizationSettings,
  InMemoryPeople,
  InMemoryRoles,
} from './testing.js';

const start = new Date('2026-10-05T10:00:00Z');
const at = (minutes: number) => new Date(start.getTime() + minutes * 60_000);
const clock = () => at(60);
const number = (index: number) => String(index).padStart(2, '0');

// Ada owns an organization of twelve members, with eleven pending invitations (one of them
// expired) and eleven pending access requests; Bob is invited by nine organizations.
function setup() {
  const people = new InMemoryPeople();
  people.add('ada', { accountId: 'usr_00', firstName: 'Ada', hasAccess: true });
  people.add('bob', {
    accountId: 'usr_bob',
    firstName: 'Bob',
    hasAccess: true,
    email: 'Bob@Example.com',
  });
  const memberships = new InMemoryMemberships();
  const roles = new InMemoryRoles(start, memberships);
  const organizations = new InMemoryOrganizations(memberships, roles);
  const settings = new InMemoryOrganizationSettings();
  settings.state.ensurePersonalOrganization = false;
  settings.state.autoCreateOrganization = false;
  const invitations = new InMemoryInvitations(memberships);
  const requests = new InMemoryAccessRequests(memberships);
  const access = new OrganizationAccess(people, organizations);
  const views = new InvitationViews(organizations, roles, people);

  const organization = (id: string, minutes: number) => {
    organizations.rows.set(
      id,
      Organization.create({
        id,
        name: `Team ${id}`,
        createdBy: 'usr_00',
        now: at(minutes),
      }).toState(),
    );
  };
  const join = (organizationId: string, accountId: string, minutes: number, roleId: string) => {
    const id = `mem_${organizationId}_${accountId}`;
    memberships.rows.set(
      id,
      Membership.create({ id, organizationId, accountId, roleId, now: at(minutes) }).toState(),
    );
  };
  organization('org_main', 0);
  for (let index = 0; index < 12; index += 1) {
    join('org_main', `usr_${number(index)}`, index, BUILT_IN_ROLE_IDS[index ? 'member' : 'owner']);
  }
  for (let index = 0; index < 11; index += 1) {
    const invitation = Invitation.issue({
      id: `inv_main_${number(index)}`,
      organizationId: 'org_main',
      email: `guest${index}@example.com`,
      roleId: BUILT_IN_ROLE_IDS.member,
      tokenHash: `hash_main_${index}`,
      invitedBy: 'usr_00',
      // The first one was sent long ago: expired, and still listed for the organization.
      now: index === 0 ? at(-30 * 24 * 60) : at(index),
    });
    invitations.rows.set(invitation.id, invitation.toState());
    const request = AccessRequest.create({
      id: `acr_main_${number(index)}`,
      organizationId: 'org_main',
      accountId: `usr_asking_${index}`,
      now: at(index),
    });
    requests.rows.set(request.id, request.toState());
  }
  for (let index = 0; index < 9; index += 1) {
    organization(`org_${number(index)}`, index);
    join(`org_${number(index)}`, 'usr_00', index, BUILT_IN_ROLE_IDS.owner);
    const invitation = Invitation.issue({
      id: `inv_bob_${number(index)}`,
      organizationId: `org_${number(index)}`,
      email: 'bob@example.com',
      roleId: BUILT_IN_ROLE_IDS.member,
      tokenHash: `hash_bob_${index}`,
      invitedBy: 'usr_00',
      now: at(index),
    });
    invitations.rows.set(invitation.id, invitation.toState());
  }
  return {
    people,
    memberships,
    organizations,
    invitations,
    requests,
    listMembers: new ListMembers(access, memberships, roles, people),
    listInvitations: new ListInvitations(access, invitations, views, clock),
    listMine: new ListMyInvitations(access, invitations, views, clock),
    listRequests: new ListAccessRequests(access, requests, people),
    listOrganizations: new ListMyOrganizations(access, organizations, settings, clock),
    listAccountOrganizations: new ListAccountOrganizations(organizations, people),
    directory: new ReadOrganizationDirectory(
      organizations,
      memberships,
      invitations,
      roles,
      people,
      views,
      clock,
    ),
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

describe('organization lists, one page at a time', () => {
  it('asks the repository for the page only, never for the whole list of members', async () => {
    const context = setup();
    const whole = vi.spyOn(context.memberships, 'list');
    const page = await context.listMembers.execute({
      sessionToken: 'ada',
      organizationId: 'org_main',
      page: { limit: 5 },
    });
    expect(page.items.map((view) => view.membership.accountId)).toEqual([
      'usr_00',
      'usr_01',
      'usr_02',
      'usr_03',
      'usr_04',
    ]);
    expect(page.items[0]).toMatchObject({ role: { id: BUILT_IN_ROLE_IDS.owner } });
    expect(page.next).not.toBeNull();
    // The limit and the place reached the query, and nothing else was read.
    expect(context.memberships.lastPageRequest).toEqual({ limit: 5, after: undefined });
    expect(whole).not.toHaveBeenCalled();

    const second = await context.listMembers.execute({
      sessionToken: 'ada',
      organizationId: 'org_main',
      page: { limit: 5, after: { key: page.next! } },
    });
    expect(context.memberships.lastPageRequest).toEqual({ limit: 5, after: { key: page.next } });
    expect(second.items[0]?.membership.accountId).toBe('usr_05');
  });

  it('answers every member once across the pages, and no cursor on the last one', async () => {
    const context = setup();
    const pages = await walk(
      (page) =>
        context.listMembers.execute({ sessionToken: 'ada', organizationId: 'org_main', page }),
      5,
    );
    expect(pages.map((page) => page.length)).toEqual([5, 5, 2]);
    expect(pages.flat().map((view) => view.membership.accountId)).toEqual(
      Array.from({ length: 12 }, (_, index) => `usr_${number(index)}`),
    );
    // A list that ends on a full page has no next page.
    const exact = await context.listMembers.execute({
      sessionToken: 'ada',
      organizationId: 'org_main',
      page: { limit: 12 },
    });
    expect(exact.items).toHaveLength(12);
    expect(exact.next).toBeNull();
  });

  it('still follows a cursor of the API 0.4.0, its item removed or not', async () => {
    const context = setup();
    const after = async (id: string, rank: number) =>
      (
        await context.listMembers.execute({
          sessionToken: 'ada',
          organizationId: 'org_main',
          page: { limit: 2, after: { id, rank } },
        })
      ).items.map((view) => view.membership.accountId);
    expect(await after('mem_org_main_usr_04', 4)).toEqual(['usr_05', 'usr_06']);
    context.memberships.rows.delete('mem_org_main_usr_04');
    // What followed the removed member now stands at its rank.
    expect(await after('mem_org_main_usr_04', 4)).toEqual(['usr_05', 'usr_06']);
  });

  it('pages what a backend reads without a person the same way', async () => {
    const context = setup();
    const members = await walk((page) => context.directory.members('org_main', page), 5);
    expect(members.flat()).toHaveLength(12);
    expect(context.memberships.lastPageRequest?.limit).toBe(5);
    const pending = await walk((page) => context.directory.pendingInvitations('org_main', page), 4);
    expect(pending.map((page) => page.length)).toEqual([4, 4, 3]);
    expect(context.invitations.lastPageRequest?.limit).toBe(4);
    const accesses = await walk((page) => context.listAccountOrganizations.page('usr_00', page), 4);
    expect(accesses.map((page) => page.length)).toEqual([4, 4, 2]);
    expect(context.organizations.lastPageRequest?.limit).toBe(4);
  });

  it('pages the pending invitations of an organization, the expired one first', async () => {
    const context = setup();
    const pages = await walk(
      (page) =>
        context.listInvitations.execute({ sessionToken: 'ada', organizationId: 'org_main', page }),
      4,
    );
    expect(pages.map((page) => page.length)).toEqual([4, 4, 3]);
    expect(pages.flat().map((view) => [view.invitation.id, view.status])[0]).toEqual([
      'inv_main_00',
      'expired',
    ]);
    expect(context.invitations.lastPageRequest?.limit).toBe(4);
  });

  it('pages the pending access requests of an organization', async () => {
    const context = setup();
    const pages = await walk(
      (page) =>
        context.listRequests.execute({ sessionToken: 'ada', organizationId: 'org_main', page }),
      4,
    );
    expect(pages.flat().map((view) => view.request.id)).toEqual(
      Array.from({ length: 11 }, (_, index) => `acr_main_${number(index)}`),
    );
    expect(context.requests.lastPageRequest?.limit).toBe(4);
  });

  it('fills the pages of a person’s invitations with those they can still answer', async () => {
    const context = setup();
    // Two organizations were deleted since, and one invitation expired: neither is listed.
    for (const id of ['org_01', 'org_02']) {
      context.organizations.rows.set(id, {
        ...context.organizations.rows.get(id)!,
        deletedAt: at(30),
        deletedBy: 'usr_00',
      });
    }
    context.invitations.rows.set('inv_bob_04', {
      ...context.invitations.rows.get('inv_bob_04')!,
      expiresAt: at(59),
    });
    const pages = await walk((page) => context.listMine.execute({ sessionToken: 'bob', page }), 2);
    // Full pages although rows were left out between them.
    expect(pages.map((page) => page.map((view) => view.invitation.id))).toEqual([
      ['inv_bob_00', 'inv_bob_03'],
      ['inv_bob_05', 'inv_bob_06'],
      ['inv_bob_07', 'inv_bob_08'],
    ]);
    expect(context.invitations.lastPageRequest?.limit).toBe(2);
  });

  it('pages a person’s organizations, and still follows a 0.4.0 cursor naming one', async () => {
    const context = setup();
    const whole = vi.spyOn(context.organizations, 'listForAccount');
    const pages = await walk(
      (page) => context.listOrganizations.execute({ sessionToken: 'ada', page }),
      4,
    );
    expect(pages.flat().map((access) => access.organization.id)).toEqual([
      'org_00',
      'org_main',
      ...Array.from({ length: 8 }, (_, index) => `org_${number(index + 1)}`),
    ]);
    expect(context.organizations.lastPageRequest?.limit).toBe(4);
    const old = await context.listOrganizations.execute({
      sessionToken: 'ada',
      page: { limit: 2, after: { id: 'org_03', rank: 4 } },
    });
    expect(old.items.map((access) => access.organization.id)).toEqual(['org_04', 'org_05']);
    // The whole list of the person's organizations is never read to answer a page.
    expect(whole).not.toHaveBeenCalled();
  });
});
