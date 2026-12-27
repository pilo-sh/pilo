import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import type { Backends } from '@/testing/backends.types';
import { openConsole } from '@/testing/console';

afterEach(() => vi.unstubAllGlobals());

const analytics = 'GET /v1/admin/analytics';
const none = { current: 0, previous: 0 };

// A ready instance (two products, an API key) with no sale yet: the figures read as empty.
function withProducts(): Backends {
  const backends = createBackends({ platformUrl: null, instanceSession: 'owner@example.test' });
  backends.fail('GET /v1/admin/api-keys', {
    status: 200,
    body: { items: [{ id: 'key_live', revokedAt: null, expiresAt: null }] },
  });
  backends.fail('GET /v1/admin/catalog/products', {
    status: 200,
    body: {
      items: [
        { id: 'prod_team', key: 'team', name: 'Team' },
        { id: 'prod_pro', key: 'pro', name: 'Pro' },
      ],
    },
  });
  backends.fail(analytics, {
    status: 200,
    body: {
      period: null,
      from: '2026-11-01T00:00:00.000Z',
      to: '2026-12-01T00:00:00.000Z',
      previousFrom: '2026-10-02T00:00:00.000Z',
      bucket: 'week',
      productIds: [],
      currencies: [],
      activeSubscriptions: none,
      newSubscriptions: none,
      checkoutsStarted: none,
    },
  });
  return backends;
}

function paramsOf(backends: Backends) {
  return backends
    .callsTo(analytics)
    .map((call) => Object.fromEntries(new URL(call.url, 'http://stub').searchParams));
}

describe('the analytics over a range of days (#543)', () => {
  it('reads the days, the buckets and the product the address holds', async () => {
    const backends = withProducts();
    await openConsole(
      '/default?from=2026-11-01&to=2026-11-30&interval=week&product=prod_pro',
      backends,
    );
    await vi.waitFor(() =>
      expect(paramsOf(backends)).toContainEqual({
        from: '2026-11-01',
        to: '2026-11-30',
        interval: 'week',
        productIds: 'prod_pro',
      }),
    );
    // The last day is the 30th: `to` is the next midnight, not one of the range's days.
    expect((await screen.findAllByText('Nov 1 – 30')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: '30 days', pressed: true })).toBeNull();
  });

  it('shows by week and for one product, then goes back to a period', async () => {
    const backends = withProducts();
    const view = await openConsole('/default?from=2026-11-01&to=2026-11-30', backends);
    await view.user.selectOptions(await screen.findByRole('combobox', { name: 'Show by' }), 'week');
    await vi.waitFor(() =>
      expect(paramsOf(backends)).toContainEqual({
        from: '2026-11-01',
        to: '2026-11-30',
        interval: 'week',
      }),
    );
    await view.user.selectOptions(
      await screen.findByRole('combobox', { name: 'Product' }),
      'prod_team',
    );
    await vi.waitFor(() =>
      expect(paramsOf(backends)).toContainEqual({
        from: '2026-11-01',
        to: '2026-11-30',
        interval: 'week',
        productIds: 'prod_team',
      }),
    );
    await view.user.click(screen.getByRole('button', { name: '7 days' }));
    await vi.waitFor(() =>
      expect(paramsOf(backends).at(-1)).toEqual({
        period: '7d',
        interval: 'week',
        productIds: 'prod_team',
      }),
    );
  });

  it('says why a range is refused', async () => {
    const backends = withProducts();
    backends.fail(analytics, {
      status: 400,
      body: { code: 'ANALYTICS_INTERVAL_TOO_FINE' },
    });
    await openConsole('/default?from=2022-01-01&to=2026-11-30&interval=day', backends);
    expect(
      await screen.findByText('Too many points for this range: show it by week or by month.'),
    ).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Show by' })).toBeTruthy();
  });
});
