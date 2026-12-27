import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import type { Backends } from '@/testing/backends.types';
import { openConsole } from '@/testing/console';

afterEach(() => vi.unstubAllGlobals());

const list = 'GET /v1/admin/organizations';
const exportRoute = 'GET /v1/admin/organizations/export';

function withCurrencies(currencies: string[]): Backends {
  const backends = createBackends({ platformUrl: null, instanceSession: 'owner@example.test' });
  backends.organizations.push({
    id: 'org_acme',
    kind: 'TEAM',
    name: 'Acme',
    ownerEmail: 'ada@acme.test',
    logoUrl: null,
  });
  backends.fail('GET /v1/admin/analytics', { status: 200, body: { currencies } }, 10);
  return backends;
}

function paramsOf(backends: Backends, route: string) {
  return backends
    .callsTo(route)
    .map((call) => Object.fromEntries(new URL(call.url, 'http://stub').searchParams));
}

describe('sorting and exporting the customers (#532)', () => {
  it('ranks them by MRR in the currency chosen', async () => {
    const backends = withCurrencies(['EUR', 'USD']);
    const view = await openConsole('/default/customers/organizations', backends);
    expect(await screen.findByText('Newest first.')).toBeTruthy();
    const mrr = screen.getByRole('option', { name: 'Highest MRR' }) as HTMLOptionElement;
    await vi.waitFor(() => expect(mrr.disabled).toBe(false));
    await view.user.selectOptions(screen.getByRole('combobox', { name: 'Order' }), 'mrr');
    await vi.waitFor(() =>
      expect(paramsOf(backends, list)).toContainEqual({ sort: 'mrr', currency: 'EUR' }),
    );
    await view.user.selectOptions(screen.getByRole('combobox', { name: 'Currency' }), 'USD');
    await vi.waitFor(() =>
      expect(paramsOf(backends, list)).toContainEqual({ sort: 'mrr', currency: 'USD' }),
    );
    expect(await screen.findByText(/Highest MRR in USD/)).toBeTruthy();
  });

  it('asks for no currency with a single one, and offers no money order without any', async () => {
    const backends = withCurrencies([]);
    await openConsole('/default/customers/organizations', backends);
    const order = await screen.findByRole('combobox', { name: 'Order' });
    const mrr = screen.getByRole('option', { name: 'Highest MRR' }) as HTMLOptionElement;
    await vi.waitFor(() => expect(mrr.disabled).toBe(true));
    expect(order).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: 'Currency' })).toBeNull();
  });

  it('exports the list as shown, and says when it is too large', async () => {
    const backends = withCurrencies(['EUR']);
    backends.fail(exportRoute, {
      status: 422,
      body: { code: 'ORGANIZATION_EXPORT_TOO_LARGE', details: { maxRows: 10000 } },
    });
    const view = await openConsole('/default/customers/organizations', backends);
    const revenue = (await screen.findByRole('option', {
      name: 'Highest revenue',
    })) as HTMLOptionElement;
    await vi.waitFor(() => expect(revenue.disabled).toBe(false));
    await view.user.selectOptions(screen.getByRole('combobox', { name: 'Order' }), 'revenue');
    expect(screen.queryByRole('combobox', { name: 'Currency' })).toBeNull();
    await view.user.click(screen.getByRole('button', { name: 'Export as CSV' }));
    expect(await screen.findByText(/More than 10,000 customers/)).toBeTruthy();
    expect(paramsOf(backends, exportRoute)).toEqual([{ sort: 'revenue', currency: 'EUR' }]);
  });
});
