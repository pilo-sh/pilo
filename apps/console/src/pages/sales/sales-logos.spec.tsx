import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import { openConsole } from '@/testing/console';

afterEach(() => vi.unstubAllGlobals());

function purchase(id: string, logoUrl: string | null) {
  return {
    id,
    product: { key: 'credits', name: 'Credits pack', kind: 'add_on' },
    revision: 1,
    price: {
      id: 'price_one',
      market: null,
      type: 'one_time',
      amount: 1000,
      currency: 'EUR',
      interval: null,
      intervalCount: 1,
      active: true,
      createdAt: '2026-12-01T00:00:00.000Z',
    },
    quantity: 1,
    status: 'COMPLETED',
    purchasedAt: '2026-12-10T00:00:00.000Z',
    refundedAt: null,
    organization: { id: `org_${id}`, name: `Org ${id}`, ownerEmail: `${id}@acme.test`, logoUrl },
    management: 'AUTONOMOUS',
  };
}

describe('organization logos in the sales lists (#487)', () => {
  it('shows the logo the API gives, else the initials', async () => {
    const backends = createBackends({ platformUrl: null, instanceSession: 'owner@example.test' });
    // A planned answer stands for the stub's missing sales route.
    backends.fail(
      'GET /v1/admin/sales/purchases',
      {
        status: 200,
        body: {
          items: [purchase('a', '/v1/organization-logos/olg_a'), purchase('b', null)],
          pageInfo: { nextCursor: null },
          counts: { completed: 2, refunded: 0, purchasedRecently: 2 },
        },
      },
      5,
    );
    await openConsole('/default/sales/purchases', backends);
    const withLogo = (await screen.findByRole('link', { name: 'Org a' })).closest(
      'div',
    )?.parentElement;
    await waitFor(() =>
      expect(withLogo?.querySelector('img')?.getAttribute('src')).toBe(
        '/v1/organization-logos/olg_a',
      ),
    );
    const without = screen.getByRole('link', { name: 'Org b' }).closest('div')?.parentElement;
    expect(without?.querySelector('img')).toBeNull();
  });
});
