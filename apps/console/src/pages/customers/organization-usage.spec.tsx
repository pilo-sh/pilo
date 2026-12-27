import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import type { Backends } from '@/testing/backends.types';
import { openConsole } from '@/testing/console';

afterEach(() => vi.unstubAllGlobals());

const base = '/v1/admin/organizations/org_acme';
const page = '/default/customers/organizations/org_acme/usage';

function credits(period: object | null) {
  return {
    unitName: 'credits',
    nextExpiry: null,
    available: 0,
    reserved: 0,
    debt: 0,
    period,
    allowance: 0,
    used: 0,
    included: [],
  };
}

function event(n: number) {
  const at = new Date(Date.UTC(2026, 11, 20, 12, 0, 0) - n * 60_000).toISOString();
  return {
    id: `uev_${n}`,
    source: 'app',
    eventId: `evt_${n}`,
    projectId: null,
    occurredAt: at,
    recordedAt: at,
    pricingVersion: 1,
    credits: 2,
    items: [{ meter: 'tokens', quantity: 1200, dimensions: {}, rate: 0.001, credits: 1.2 }],
    metadata: {},
  };
}

function withUsage(period: object | null, events: object[]): Backends {
  const backends = createBackends({ platformUrl: null, instanceSession: 'owner@example.test' });
  backends.organizations.push({
    id: 'org_acme',
    kind: 'TEAM',
    name: 'Acme',
    ownerEmail: 'ada@acme.test',
    logoUrl: null,
  });
  backends.fail(`GET ${base}/credits`, { status: 200, body: credits(period) }, 5);
  backends.fail(
    `GET ${base}/usage`,
    {
      status: 200,
      body: {
        groupBy: 'meter',
        items: [
          { key: 'images', quantity: 3, credits: 1.5, lines: 3 },
          { key: 'tokens', quantity: 52000, credits: 52, lines: 40 },
        ],
        pageInfo: { nextCursor: null },
      },
    },
    5,
  );
  backends.fail(`GET ${base}/usage-events`, { status: 200, body: { items: events } });
  return backends;
}

function paramsOf(backends: Backends, route: string) {
  return backends
    .callsTo(route)
    .map((call) => Object.fromEntries(new URL(call.url, 'http://stub').searchParams));
}

describe("a customer's usage (#534)", () => {
  it('totals the credit period per meter, the costliest first', async () => {
    const period = { start: '2026-12-01T00:00:00.000Z', end: '2027-01-01T00:00:00.000Z' };
    const backends = withUsage(period, []);
    await openConsole(page, backends);
    const table = await screen.findByRole('table', { name: 'This period' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((row) => within(row).getAllByRole('cell')[0]?.textContent)).toEqual([
      'tokens',
      'images',
    ]);
    expect(paramsOf(backends, `GET ${base}/usage`)[0]).toMatchObject({
      from: period.start,
      to: period.end,
      groupBy: 'meter',
    });
    expect(await screen.findByText('No usage events yet')).toBeTruthy();
  });

  it('totals the last 30 days without a credit period', async () => {
    const backends = withUsage(null, []);
    await openConsole(page, backends);
    expect(await screen.findByText(/the last 30 days/)).toBeTruthy();
    await vi.waitFor(() => expect(backends.callsTo(`GET ${base}/usage`)).toHaveLength(1));
    const { from, to } = paramsOf(backends, `GET ${base}/usage`)[0] ?? {};
    expect(Date.parse(to ?? '') - Date.parse(from ?? '')).toBe(30 * 24 * 3600 * 1000);
  });

  it('lists the events and reads older ones before the last', async () => {
    const first = Array.from({ length: 50 }, (_, n) => event(n));
    const backends = withUsage(null, first);
    const view = await openConsole(page, backends);
    const table = await screen.findByRole('table', { name: 'Recent events' });
    expect(within(table).getAllByText('tokens × 1,200')).toHaveLength(50);
    backends.fail(`GET ${base}/usage-events`, { status: 200, body: { items: [event(50)] } });
    await view.user.click(screen.getByRole('button', { name: 'Older events' }));
    await vi.waitFor(() => expect(within(table).getAllByText('tokens × 1,200')).toHaveLength(51));
    expect(paramsOf(backends, `GET ${base}/usage-events`)[1]).toEqual({
      before: event(49).recordedAt,
    });
    expect(screen.queryByRole('button', { name: 'Older events' })).toBeNull();
  });
});
