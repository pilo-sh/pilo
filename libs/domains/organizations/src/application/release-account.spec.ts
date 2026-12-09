import { describe, expect, it } from 'vitest';
import { AccessRequest } from '../domain/access-request.js';
import { Membership } from '../domain/membership.js';
import { Organization } from '../domain/organization.js';
import { BUILT_IN_ROLE_IDS } from '../domain/organizations.constants.js';
import { ReleaseAccount } from './release-account.js';
import {
  InMemoryAccessRequests,
  InMemoryCommerce,
  InMemoryMemberships,
  InMemoryOrganizations,
  InMemoryRoles,
} from './testing.js';

const now = new Date('2026-12-02T10:00:00Z');

function join(organizationId: string, accountId: string, roleId: string, id: string) {
  return Membership.create({ id, organizationId, accountId, roleId, now });
}

async function setup() {
  const memberships = new InMemoryMemberships();
  const organizations = new InMemoryOrganizations(memberships, new InMemoryRoles(now, memberships));
  const accessRequests = new InMemoryAccessRequests(memberships);
  const commerce = new InMemoryCommerce();
  // Ada: her PERSONAL organization, a member of Bob's team.
  await organizations.create(
    Organization.createPersonal({ id: 'org_ada', accountId: 'usr_ada', now }),
    join('org_ada', 'usr_ada', BUILT_IN_ROLE_IDS.owner, 'mem_1'),
  );
  await organizations.create(
    Organization.create({ id: 'org_team', name: 'Team', createdBy: 'usr_bob', now }),
    join('org_team', 'usr_bob', BUILT_IN_ROLE_IDS.owner, 'mem_2'),
  );
  await memberships.change('org_team', (members) =>
    members.save(join('org_team', 'usr_ada', BUILT_IN_ROLE_IDS.member, 'mem_3')),
  );
  await accessRequests.insert(
    AccessRequest.create({ id: 'acr_1', organizationId: 'org_other', accountId: 'usr_ada', now }),
  );
  const release = new ReleaseAccount(
    organizations,
    memberships,
    accessRequests,
    commerce,
    () => now,
  );
  return { organizations, memberships, accessRequests, commerce, release };
}

describe('ReleaseAccount', () => {
  it('lets a member of a team go: its PERSONAL organization deleted, memberships, requests', async () => {
    const { organizations, memberships, accessRequests, release } = await setup();
    expect(await release.blockerOf('usr_ada')).toBeNull();

    await release.release('usr_ada');
    expect(await organizations.listForAccount('usr_ada')).toEqual([]);
    expect(await memberships.isMember('org_team', 'usr_ada')).toBe(false);
    expect(await memberships.isMember('org_team', 'usr_bob')).toBe(true);
    expect(await accessRequests.listPendingOf('usr_ada')).toEqual([]);
    expect(organizations.rows.get('org_ada')?.deletedAt).toEqual(now);
    // Idempotent.
    await release.release('usr_ada');
    // Reported once each: no member of the team removed Ada, an admin deleted her account.
    expect(memberships.reported).toMatchObject([
      {
        type: 'member.removed',
        data: { organizationId: 'org_team', accountId: 'usr_ada', actorAccountId: null },
      },
    ]);
    expect(organizations.reported).toMatchObject([
      { type: 'organization.deleted', data: { organizationId: 'org_ada' } },
    ]);
  });

  it('refuses the owner of a team, and an organization with a running paid subscription', async () => {
    const { commerce, release } = await setup();
    expect(await release.blockerOf('usr_bob')).toBe('OWNS_ORGANIZATIONS');
    commerce.rows.set('org_ada', { status: 'AT_RISK', primaryProduct: null, mrr: [] });
    expect(await release.blockerOf('usr_ada')).toBe('HAS_ACTIVE_SUBSCRIPTIONS');
    commerce.rows.set('org_ada', { status: 'FREE', primaryProduct: null, mrr: [] });
    expect(await release.blockerOf('usr_ada')).toBeNull();
  });

  it('names the organizations that block (#404)', async () => {
    const { organizations, commerce, release } = await setup();
    await organizations.create(
      Organization.create({ id: 'org_second', name: 'Second', createdBy: 'usr_bob', now }),
      join('org_second', 'usr_bob', BUILT_IN_ROLE_IDS.owner, 'mem_4'),
    );
    const block = await release.blockOf('usr_bob');
    expect(block?.blocker).toBe('OWNS_ORGANIZATIONS');
    expect(block?.organizations.toSorted((a, b) => a.id.localeCompare(b.id))).toEqual([
      { id: 'org_second', kind: 'TEAM', name: 'Second' },
      { id: 'org_team', kind: 'TEAM', name: 'Team' },
    ]);
    // A team the account is a plain member of never blocks; its paid PERSONAL organization does.
    commerce.rows.set('org_ada', { status: 'SUBSCRIBED', primaryProduct: null, mrr: [] });
    commerce.rows.set('org_team', { status: 'SUBSCRIBED', primaryProduct: null, mrr: [] });
    expect(await release.blockOf('usr_ada')).toEqual({
      blocker: 'HAS_ACTIVE_SUBSCRIPTIONS',
      organizations: [{ id: 'org_ada', kind: 'PERSONAL', name: null }],
    });
    commerce.rows.delete('org_ada');
    expect(await release.blockOf('usr_ada')).toBeNull();
  });

  it('reports the person as the actor when they delete their own account (#404)', async () => {
    const { organizations, memberships, release } = await setup();
    await release.release('usr_ada', 'usr_ada');
    expect(memberships.reported).toMatchObject([
      {
        type: 'member.removed',
        data: { organizationId: 'org_team', accountId: 'usr_ada', actorAccountId: 'usr_ada' },
      },
    ]);
    expect(organizations.reported).toMatchObject([
      {
        type: 'organization.deleted',
        data: { organizationId: 'org_ada', actorAccountId: 'usr_ada' },
      },
    ]);
  });
});
