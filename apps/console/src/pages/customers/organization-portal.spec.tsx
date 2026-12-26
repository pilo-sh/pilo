import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import type { Backends } from '@/testing/backends.types';
import { openConsole } from '@/testing/console';

afterEach(() => vi.unstubAllGlobals());

const portal = 'POST /v1/admin/billing/organizations/org_acme/portal';

function withTeam(): Backends {
  const backends = createBackends({ platformUrl: null, instanceSession: 'owner@example.test' });
  backends.organizations.push({
    id: 'org_acme',
    kind: 'TEAM',
    name: 'Acme',
    ownerEmail: 'ada@acme.test',
    logoUrl: null,
  });
  return backends;
}

async function openPortal(backends: Backends) {
  const view = await openConsole('/default/customers/organizations/org_acme', backends);
  await view.user.click(await screen.findByRole('button', { name: 'Organization actions' }));
  await view.user.click(await screen.findByRole('menuitem', { name: 'Customer portal link' }));
  const dialog = await screen.findByRole('dialog', { name: 'Customer portal link for Acme' });
  expect(within(dialog).getByText(/Share it only with the organization/)).toBeTruthy();
  return { view, dialog };
}

describe('the customer portal link (#519)', () => {
  it('creates the link on demand and shows it to copy', async () => {
    const backends = withTeam();
    backends.fail(portal, {
      status: 200,
      body: { url: 'https://billing.stripe.test/p/session/abc' },
    });
    const { view, dialog } = await openPortal(backends);
    expect(backends.callsTo(portal)).toHaveLength(0);
    await view.user.click(within(dialog).getByRole('button', { name: 'Create the link' }));
    expect(
      await within(dialog).findByText('https://billing.stripe.test/p/session/abc'),
    ).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Copy the link' })).toBeTruthy();
  });

  it('points at the payment settings while the portal has no return address', async () => {
    const backends = withTeam();
    backends.fail(portal, {
      status: 422,
      body: { code: 'BILLING_PORTAL_NOT_CONFIGURED', message: '' },
    });
    const { view, dialog } = await openPortal(backends);
    await view.user.click(within(dialog).getByRole('button', { name: 'Create the link' }));
    expect(
      await within(dialog).findByRole('link', {
        name: 'Set the portal return address in the payment settings',
      }),
    ).toBeTruthy();
  });
});

describe('renaming an organization (#521)', () => {
  it('renames a team and shows its new name', async () => {
    const backends = withTeam();
    const route = 'PATCH /v1/admin/organizations/org_acme';
    backends.fail(route, {
      status: 200,
      body: {
        id: 'org_acme',
        kind: 'TEAM',
        name: 'Acme Labs',
        owner: { accountId: 'acc_ada', email: 'ada@acme.test' },
        logoUrl: null,
        memberCount: 1,
        createdAt: '2026-12-01T00:00:00.000Z',
        commerce: { status: 'FREE', primaryProduct: null, mrr: [] },
        membersByRole: [],
        revenue: [],
      },
    });
    const view = await openConsole('/default/customers/organizations/org_acme', backends);
    await view.user.click(await screen.findByRole('button', { name: 'Organization actions' }));
    await view.user.click(await screen.findByRole('menuitem', { name: 'Rename' }));
    const dialog = await screen.findByRole('dialog', { name: 'Rename the organization' });
    const input = within(dialog).getByLabelText('Name');
    await view.user.clear(input);
    await view.user.type(input, '  Acme Labs ');
    await view.user.click(within(dialog).getByRole('button', { name: 'Rename' }));
    expect(await screen.findByRole('heading', { name: 'Acme Labs', level: 1 })).toBeTruthy();
    expect(backends.callsTo(route)[0]?.body).toEqual({ name: 'Acme Labs' });
  });

  it('offers no renaming for a personal organization', async () => {
    const backends = withTeam();
    backends.organizations[0] = { ...backends.organizations[0]!, kind: 'PERSONAL', name: null };
    const view = await openConsole('/default/customers/organizations/org_acme', backends);
    await view.user.click(await screen.findByRole('button', { name: 'Organization actions' }));
    const menu = await screen.findByRole('menu');
    expect(within(menu).queryByRole('menuitem', { name: 'Rename' })).toBeNull();
  });
});
