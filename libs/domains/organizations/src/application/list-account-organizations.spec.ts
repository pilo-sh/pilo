import { describe, expect, it } from 'vitest';
import { AccountNotFoundError } from '../domain/errors.js';
import { BUILT_IN_ROLE_IDS } from '../domain/organizations.constants.js';
import { ListAccountOrganizations } from './list-account-organizations.js';
import {
  InMemoryMemberships,
  InMemoryOrganizations,
  InMemoryPeople,
  InMemoryRoles,
} from './testing.js';
import { Membership } from '../domain/membership.js';
import { Organization } from '../domain/organization.js';

const now = new Date('2026-10-05T10:00:00Z');

describe('ListAccountOrganizations', () => {
  it("lists an account's organizations with its role, and refuses an unknown account", async () => {
    const people = new InMemoryPeople();
    people.add('ada', { accountId: 'usr_ada', firstName: 'Ada', hasAccess: true });
    const memberships = new InMemoryMemberships();
    const organizations = new InMemoryOrganizations(
      memberships,
      new InMemoryRoles(now, memberships),
    );
    await organizations.create(
      Organization.create({ id: 'org_acme', name: 'Acme', createdBy: 'usr_ada', now }),
      Membership.create({
        id: 'mem_1',
        organizationId: 'org_acme',
        accountId: 'usr_ada',
        roleId: BUILT_IN_ROLE_IDS.owner,
        now,
      }),
    );
    const list = new ListAccountOrganizations(organizations, people);
    const [access] = await list.execute('usr_ada');
    expect(access?.organization.id).toBe('org_acme');
    expect(access?.role.id).toBe(BUILT_IN_ROLE_IDS.owner);
    await expect(list.execute('usr_nobody')).rejects.toBeInstanceOf(AccountNotFoundError);
  });
});
