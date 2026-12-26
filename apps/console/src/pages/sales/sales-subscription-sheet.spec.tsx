import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import { openConsole } from '@/testing/console';

afterEach(() => vi.unstubAllGlobals());

const subscription = {
  id: 'sub_pro',
  product: { key: 'pro', name: 'Pro', kind: 'plan' },
  revision: 2,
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
  management: 'BILLING',
  startedAt: '2026-11-01T00:00:00.000Z',
  currentPeriod: { start: '2026-12-01T00:00:00.000Z', end: '2027-01-01T00:00:00.000Z' },
  pendingChange: null,
  canceledAt: '2026-12-15T00:00:00.000Z',
  endsAt: '2027-01-01T00:00:00.000Z',
  organization: { id: 'org_acme', name: 'Acme', ownerEmail: 'ada@acme.test', logoUrl: null },
  status: 'ending',
  renewsAt: null,
  graceEndsAt: null,
  trialEndsAt: null,
  discount: null,
};

describe('a subscription sheet in Sales', () => {
  it('opens from its row, with where it stands and a way to its organization', async () => {
    const backends = createBackends({ platformUrl: null, instanceSession: 'owner@example.test' });
    // A planned answer stands for the stub's missing sales route.
    backends.fail(
      'GET /v1/admin/sales/subscriptions',
      {
        status: 200,
        body: {
          items: [subscription],
          pageInfo: { nextCursor: null },
          counts: { active: 0, trialing: 0, past_due: 0, ending: 1, ended: 0, endedRecently: 0 },
        },
      },
      5,
    );
    const view = await openConsole('/default/sales/subscriptions', backends);
    await view.user.click(await screen.findByRole('button', { name: 'Pro' }));
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByText('Canceled on')).toBeTruthy();
    expect(within(sheet).getByText('Ends')).toBeTruthy();
    expect(within(sheet).getByText('The payment provider')).toBeTruthy();
    expect(within(sheet).getByText('sub_pro')).toBeTruthy();
    expect(
      within(sheet).getByRole('link', { name: 'Open the organization' }).getAttribute('href'),
    ).toBe('/console/default/customers/organizations/org_acme');
  });
});
