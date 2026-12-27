import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import type { Backends } from '@/testing/backends.types';
import { openConsole } from '@/testing/console';

afterEach(() => vi.unstubAllGlobals());

const base = '/v1/admin/organizations/org_acme';

function role(id: string, key: string | null, name: string) {
  return {
    id,
    key,
    name,
    scope: 'organization',
    permissions: [],
    memberCount: 1,
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
  };
}

function withMembers(): Backends {
  const backends = createBackends({ platformUrl: null, instanceSession: 'owner@example.test' });
  backends.organizations.push({
    id: 'org_acme',
    kind: 'TEAM',
    name: 'Acme',
    ownerEmail: 'ada@acme.test',
    logoUrl: null,
  });
  backends.fail(
    'GET /v1/admin/roles',
    {
      status: 200,
      body: {
        items: [
          role('rol_owner', 'owner', 'Owner'),
          role('rol_admin', 'admin', 'Admin'),
          role('rol_member', 'member', 'Member'),
        ],
      },
    },
    10,
  );
  backends.fail(
    `GET ${base}/members`,
    {
      status: 200,
      body: {
        items: [
          {
            membershipId: 'mem_ada',
            accountId: 'acc_ada',
            email: 'ada@acme.test',
            roleId: 'rol_owner',
            joinedAt: '2026-12-01T00:00:00.000Z',
          },
          {
            membershipId: 'mem_bob',
            accountId: 'acc_bob',
            email: 'bob@acme.test',
            roleId: 'rol_member',
            joinedAt: '2026-12-02T00:00:00.000Z',
          },
        ],
        pageInfo: { nextCursor: null },
      },
    },
    10,
  );
  return backends;
}

async function act(backends: Backends, email: string, item: string) {
  const view = await openConsole('/default/customers/organizations/org_acme/members', backends);
  await view.user.click(await screen.findByRole('button', { name: `Actions for ${email}` }));
  await view.user.click(await screen.findByRole('menuitem', { name: item }));
  return { view, ask: await screen.findByRole('alertdialog') };
}

describe("managing a customer's members (#531)", () => {
  it("changes a member's role", async () => {
    const backends = withMembers();
    const route = `PATCH ${base}/members/mem_bob`;
    backends.fail(route, { status: 204 });
    const { view, ask } = await act(backends, 'bob@acme.test', 'Change role');
    const submit = within(ask).getByRole('button', { name: 'Change role' });
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    await view.user.selectOptions(within(ask).getByLabelText('Role'), 'rol_admin');
    await view.user.click(submit);
    await vi.waitFor(() => expect(backends.callsTo(route)).toHaveLength(1));
    expect(backends.callsTo(route)[0]?.body).toEqual({ roleId: 'rol_admin' });
  });

  it('makes a member the owner, the current owners taking the role chosen', async () => {
    const backends = withMembers();
    const route = `POST ${base}/ownership-transfer`;
    backends.fail(route, { status: 204 });
    const { view, ask } = await act(backends, 'bob@acme.test', 'Make owner');
    const roles = within(ask).getByLabelText('Role of the current owners');
    expect(within(roles).queryByRole('option', { name: 'Owner' })).toBeNull();
    await view.user.selectOptions(roles, 'rol_member');
    await view.user.click(within(ask).getByRole('button', { name: 'Transfer ownership' }));
    await vi.waitFor(() => expect(backends.callsTo(route)).toHaveLength(1));
    expect(backends.callsTo(route)[0]?.body).toEqual({
      membershipId: 'mem_bob',
      previousOwnerRoleId: 'rol_member',
    });
  });

  it('offers no ownership transfer to the owner, and says the last owner stays', async () => {
    const backends = withMembers();
    const route = `DELETE ${base}/members/mem_ada`;
    backends.fail(route, { status: 409, body: { code: 'LAST_OWNER' } });
    const view = await openConsole('/default/customers/organizations/org_acme/members', backends);
    await view.user.click(await screen.findByRole('button', { name: 'Actions for ada@acme.test' }));
    expect(screen.queryByRole('menuitem', { name: 'Make owner' })).toBeNull();
    await view.user.click(await screen.findByRole('menuitem', { name: 'Remove' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Remove ada@acme.test?' });
    await view.user.click(within(ask).getByRole('button', { name: 'Remove member' }));
    expect(await within(ask).findByText(/last owner/)).toBeTruthy();
  });
});
