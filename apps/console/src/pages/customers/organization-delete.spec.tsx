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
    await view.user.click(within(ask).getByRole('button', { name: 'Delete organization' }));
    await waitFor(() => expect(backends.callsTo(deletion)).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(await screen.findByRole('heading', { name: 'Organizations', level: 1 })).toBeTruthy();
  });

  it('says a running paid subscription blocks it', async () => {
    const backends = withTeam();
    backends.fail(deletion, {
      status: 409,
      body: { code: 'ORGANIZATION_HAS_ACTIVE_SUBSCRIPTIONS', message: '' },
    });
    const { view, ask } = await askDeletion(backends);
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
    await view.user.click(within(ask).getByRole('button', { name: 'Delete account' }));
    const link = await within(ask).findByRole('link', { name: 'Acme' });
    expect(link.getAttribute('href')).toBe(`/console${page}`);
  });
});
