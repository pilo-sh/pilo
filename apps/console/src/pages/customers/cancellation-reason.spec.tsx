import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import type { Backends } from '@/testing/backends.types';
import { openConsole } from '@/testing/console';

afterEach(() => vi.unstubAllGlobals());

function subscription(patch: object = {}) {
  return {
    id: 'sub_pro',
    organizationId: 'org_acme',
    product: { key: 'pro', name: 'Pro', kind: 'plan' },
    revision: 1,
    price: {
      id: 'price_pro',
      market: null,
      type: 'recurring',
      amount: 1900,
      currency: 'EUR',
      interval: 'month',
      intervalCount: 1,
      active: true,
      createdAt: '2026-11-01T00:00:00.000Z',
    },
    quantity: 1,
    status: 'active',
    management: 'AUTONOMOUS',
    startedAt: '2026-11-01T00:00:00.000Z',
    currentPeriod: { start: '2026-12-01T00:00:00.000Z', end: '2027-01-01T00:00:00.000Z' },
    pendingChange: null,
    canceledAt: null,
    cancellation: null,
    endsAt: null,
    mrr: null,
    provider: null,
    trialEndsAt: null,
    discount: null,
    ...patch,
  };
}

function withSubscription(one: object): Backends {
  const backends = createBackends({ platformUrl: null, instanceSession: 'owner@example.test' });
  backends.organizations.push({
    id: 'org_acme',
    kind: 'TEAM',
    name: 'Acme',
    ownerEmail: 'ada@acme.test',
    logoUrl: null,
  });
  backends.fail(
    'GET /v1/admin/organizations/org_acme/commerce',
    {
      status: 200,
      body: {
        entitlements: {},
        primaryProduct: null,
        subscriptions: [one],
        purchases: [],
        allocations: [],
      },
    },
    10,
  );
  return backends;
}

describe('why a subscription was canceled (#533)', () => {
  it('sends the reason and the comment with the cancellation', async () => {
    const backends = withSubscription(subscription());
    const route = 'POST /v1/admin/subscriptions/sub_pro/cancel';
    backends.fail(route, {
      status: 200,
      body: subscription({ status: 'canceled', endsAt: '2027-01-01T00:00:00.000Z' }),
    });
    const view = await openConsole('/default/customers/organizations/org_acme', backends);
    await view.user.click(await screen.findByRole('button', { name: 'Actions for Pro' }));
    await view.user.click(await screen.findByRole('menuitem', { name: 'Cancel' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Cancel Pro?' });
    await view.user.selectOptions(within(ask).getByLabelText('Reason (optional)'), 'TOO_EXPENSIVE');
    await view.user.type(
      within(ask).getByLabelText("Customer's comment (optional)"),
      ' Budget cut ',
    );
    await view.user.click(within(ask).getByRole('button', { name: 'Cancel the subscription' }));
    await vi.waitFor(() => expect(backends.callsTo(route)).toHaveLength(1));
    expect(backends.callsTo(route)[0]?.body).toEqual({
      effective: 'END_OF_PERIOD',
      reason: 'TOO_EXPENSIVE',
      comment: 'Budget cut',
    });
  });

  it('sends neither when nothing is said', async () => {
    const backends = withSubscription(subscription());
    const route = 'POST /v1/admin/subscriptions/sub_pro/cancel';
    backends.fail(route, { status: 200, body: subscription({ status: 'canceled' }) });
    const view = await openConsole('/default/customers/organizations/org_acme', backends);
    await view.user.click(await screen.findByRole('button', { name: 'Actions for Pro' }));
    await view.user.click(await screen.findByRole('menuitem', { name: 'Cancel' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Cancel Pro?' });
    await view.user.click(within(ask).getByRole('button', { name: 'Cancel the subscription' }));
    await vi.waitFor(() => expect(backends.callsTo(route)).toHaveLength(1));
    expect(backends.callsTo(route)[0]?.body).toEqual({ effective: 'END_OF_PERIOD' });
  });

  it('shows why on a subscription that ends', async () => {
    await openConsole(
      '/default/customers/organizations/org_acme',
      withSubscription(
        subscription({
          status: 'canceled',
          canceledAt: '2026-12-20T00:00:00.000Z',
          endsAt: '2027-01-01T00:00:00.000Z',
          cancellation: { reason: 'MISSING_FEATURES', comment: 'No SSO' },
        }),
      ),
    );
    expect(await screen.findByText('Why: Missing features · « No SSO »')).toBeTruthy();
  });
});
