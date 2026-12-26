import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import type { Backends } from '@/testing/backends.types';
import { openConsole } from '@/testing/console';

afterEach(() => vi.unstubAllGlobals());

const page = '/default/customers/organizations/org_acme';
const deletion = 'DELETE /v1/admin/organizations/org_acme';

function withTeam(): Backends {
  const backends = createBackends({ platformUrl: null, instanceSession: 'owner@example.test' });
  backends.organizations.push({
    id: 'org_acme',
    kind: 'TEAM',
    name: 'Acme',
    ownerEmail: 'ada@acme.test',
    logoUrl: null,
  });
  backends.accounts.push({
    id: 'acc_ada',
    email: 'ada@acme.test',
    firstName: 'Ada',
    avatarUrl: null,
  });
  return backends;
}

async function askDeletion(backends: Backends) {
  const view = await openConsole(page, backends);
  await view.user.click(await screen.findByRole('button', { name: 'Organization actions' }));
  await view.user.click(await screen.findByRole('menuitem', { name: 'Delete organization' }));
  const ask = await screen.findByRole('alertdialog');
  expect(within(ask).getByText('Delete Acme?')).toBeTruthy();
  return { view, ask };
}

describe('deleting an organization (#513)', () => {
  it('deletes it after asking, then goes back to the list', async () => {
    const backends = withTeam();
    const { view, ask } = await askDeletion(backends);
    expect(within(ask).getByText(/payment history are kept/)).toBeTruthy();
    const confirm = within(ask).getByRole('button', { name: 'Delete organization' });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    await view.user.type(within(ask).getByLabelText('Type Acme to confirm'), 'Acm');
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    await view.user.type(within(ask).getByLabelText('Type Acme to confirm'), 'e');
    await view.user.click(confirm);
    await waitFor(() => expect(backends.callsTo(deletion)).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(await screen.findByRole('heading', { name: 'Customers', level: 1 })).toBeTruthy();
  });

  it('says a running paid subscription blocks it', async () => {
    const backends = withTeam();
    backends.fail(deletion, {
      status: 409,
      body: { code: 'ORGANIZATION_HAS_ACTIVE_SUBSCRIPTIONS', message: '' },
    });
    const { view, ask } = await askDeletion(backends);
    await view.user.type(within(ask).getByLabelText('Type Acme to confirm'), 'Acme');
    await view.user.click(within(ask).getByRole('button', { name: 'Delete organization' }));
    expect(
      await within(ask).findByText(
        'This organization has a running paid subscription: it must end first.',
      ),
    ).toBeTruthy();
  });

  it('links an account deletion refusal to the organizations that block it', async () => {
    const backends = withTeam();
    backends.fail('DELETE /v1/admin/accounts/acc_ada', {
      status: 409,
      body: {
        code: 'ACCOUNT_OWNS_ORGANIZATIONS',
        message: '',
        details: { organizations: [{ id: 'org_acme', kind: 'TEAM', name: 'Acme' }] },
      },
    });
    const view = await openConsole('/default/customers/accounts', backends);
    await view.user.click(await screen.findByRole('button', { name: /Ada/ }));
    const sheet = await screen.findByRole('dialog');
    await view.user.click(within(sheet).getByRole('button', { name: 'Delete' }));
    const ask = await screen.findByRole('alertdialog');
    await view.user.type(
      within(ask).getByLabelText('Type ada@acme.test to confirm'),
      'ada@acme.test',
    );
    await view.user.click(within(ask).getByRole('button', { name: 'Delete account' }));
    const link = await within(ask).findByRole('link', { name: 'Acme' });
    expect(link.getAttribute('href')).toBe(`/console${page}`);
  });

  it('offers credits, copies the id and writes to the owner from the same menu', async () => {
    const backends = withTeam();
    backends.fail(
      'GET /v1/admin/organizations/org_acme/credits',
      {
        status: 200,
        body: {
          unitName: 'credits',
          nextExpiry: null,
          available: 0,
          reserved: 0,
          debt: 0,
          period: null,
          allowance: 0,
          used: 0,
          included: [],
        },
      },
      5,
    );
    const view = await openConsole(page, backends);
    await view.user.click(await screen.findByRole('button', { name: 'Organization actions' }));
    const menu = await screen.findByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: 'Copy organization ID' })).toBeTruthy();
    expect(within(menu).getByRole('menuitem', { name: 'Email the owner' })).toBeTruthy();
    await view.user.click(within(menu).getByRole('menuitem', { name: 'Offer credits' }));
    expect(await screen.findByRole('dialog', { name: /^Offer/ })).toBeTruthy();
  });
});

describe('customers and users (#524)', () => {
  it("lists a customer's members, each opening the users page searched on them", async () => {
    const backends = withTeam();
    backends.fail(
      'GET /v1/admin/organizations/org_acme/members',
      {
        status: 200,
        body: {
          items: [
            {
              membershipId: 'mem_1',
              accountId: 'acc_ada',
              email: 'ada@acme.test',
              roleId: 'owner',
              joinedAt: '2026-12-01T00:00:00.000Z',
            },
          ],
          pageInfo: { nextCursor: null },
        },
      },
      5,
    );
    const view = await openConsole(`${page}/members`, backends);
    await view.user.click(await screen.findByRole('link', { name: 'ada@acme.test' }));
    expect(await screen.findByRole('heading', { name: 'Users', level: 1 })).toBeTruthy();
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('ada@acme.test');
  });

  it('shows whether sign-ups are open on the users page', async () => {
    await openConsole('/default/customers/accounts', withTeam());
    expect(await screen.findByRole('link', { name: /Sign-ups open/ })).toBeTruthy();
  });
});
