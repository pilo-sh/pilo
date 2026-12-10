import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import type { Backends, StubBilling } from '@/testing/backends.types';
import { openConsole } from '@/testing/console';

afterEach(() => vi.unstubAllGlobals());

const monthly = (id: string, amount: number) => ({
  id,
  market: null,
  type: 'recurring' as const,
  amount,
  currency: 'EUR',
  interval: 'month' as const,
  intervalCount: 1,
  active: true,
});

// A connected Stripe account and a catalog: Pro (two prices) and Team (one, linked by hand).
function connected(billing: Partial<StubBilling> = {}): Backends {
  const backends = createBackends({ platformUrl: null, instanceSession: 'owner@example.test' });
  backends.billing = {
    products: [
      {
        id: 'prod_pro',
        key: 'pro',
        name: 'Pro',
        active: true,
        prices: [monthly('prc_pro', 900), monthly('prc_pro_plus', 1900)],
      },
      {
        id: 'prod_team',
        key: 'team',
        name: 'Team',
        active: true,
        prices: [monthly('prc_team', 4900)],
      },
    ],
    mappings: [
      {
        catalogPriceId: 'prc_team',
        providerConfigurationId: 'bpc_stub',
        externalPriceId: 'price_by_hand',
        origin: 'MANUAL',
        taxBehavior: 'unspecified',
        createdAt: '2026-12-01T12:00:00.000Z',
      },
    ],
    taxHandling: 'none',
    priceTaxBehavior: null,
    providerTax: 'READY',
    missing: [],
    defaultTaxCode: null,
    taxCodes: {},
    publishFailures: {},
    ...billing,
  };
  return backends;
}

function rowOf(text: string): HTMLElement {
  const row = screen.getAllByRole('row').find((one) => one.textContent?.includes(text));
  if (!row) throw new Error(`no row with ${text}`);
  return row;
}

describe('publishing the catalog to the payment provider', () => {
  it('publishes one price, and tells a price linked by hand', async () => {
    const backends = connected();
    const view = await openConsole('/default/payments/prices', backends);
    await screen.findByText('price_by_hand');
    expect(within(rowOf('price_by_hand')).getByText('Linked by hand')).toBeTruthy();

    await view.user.click(within(rowOf('€9.00')).getByRole('button', { name: 'Publish' }));
    expect(await screen.findByText('price_pilo_prc_pro')).toBeTruthy();
    expect(within(rowOf('price_pilo_prc_pro')).getByText('Published by Pilo')).toBeTruthy();
    expect(backends.callsTo('POST /v1/admin/billing/prices/prc_pro/publish')).toHaveLength(1);
  });

  it('publishes the whole catalog and reports each outcome', async () => {
    const backends = connected({ publishFailures: { prc_pro_plus: 'PRICE_NOT_REPRESENTABLE' } });
    const view = await openConsole('/default/payments/prices', backends);
    await view.user.click(
      await screen.findByRole('button', { name: 'Publish the catalog to Stripe' }),
    );
    const report = await screen.findByText(
      '1 price published · 1 linked by hand, left as is · 1 failed',
    );
    expect(report).toBeTruthy();
    expect(
      screen.getByText(/Pro · €19.00 \/ month: Stripe cannot represent this price/),
    ).toBeTruthy();
    expect(backends.callsTo('POST /v1/admin/billing/prices/publish')[0]?.body).toEqual({});
  });

  it('names the rights a key lacks when the whole run is refused', async () => {
    const backends = connected();
    backends.fail('POST /v1/admin/billing/prices/publish', {
      status: 422,
      body: {
        code: 'PROVIDER_CREDENTIALS_INSUFFICIENT',
        message: '',
        details: { permissions: ['products', 'prices'] },
      },
    });
    const view = await openConsole('/default/payments/prices', backends);
    await view.user.click(
      await screen.findByRole('button', { name: 'Publish the catalog to Stripe' }),
    );
    expect(
      await screen.findByText('Missing in Stripe: Products (write), Prices (write).'),
    ).toBeTruthy();
    expect(backends.billing?.mappings).toHaveLength(1);
  });
});

describe('the tax settings', () => {
  it('says what the provider lacks before turning its tax on', async () => {
    const backends = connected({ providerTax: 'NOT_CONFIGURED', missing: ['head_office'] });
    const view = await openConsole('/default/payments/tax', backends);
    expect(await screen.findByText('Tax not set up in Stripe')).toBeTruthy();
    await view.user.click(screen.getByRole('radio', { name: /Stripe computes tax/ }));
    await view.user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Tax is not set up in Stripe yet.')).toBeTruthy();
    expect(screen.getAllByText('Missing in Stripe: head_office.').length).toBeGreaterThan(0);
    expect(backends.billing?.taxHandling).toBe('none');
  });

  it('publishes the linked prices again when the tax behaviour changes', async () => {
    const backends = connected();
    const view = await openConsole('/default/payments/tax', backends);
    await view.user.click(await screen.findByRole('radio', { name: /Stripe computes tax/ }));
    await view.user.selectOptions(screen.getByLabelText('Catalog prices'), 'inclusive');
    await view.user.click(screen.getByRole('button', { name: 'Save' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Publish 1 price again?')).toBeTruthy();
    await view.user.click(within(dialog).getByRole('button', { name: 'Save and publish again' }));
    await waitFor(() => expect(backends.billing?.taxHandling).toBe('provider_tax'));
    expect(backends.callsTo('PUT /v1/admin/billing/tax').at(-1)?.body).toEqual({
      taxHandling: 'provider_tax',
      priceTaxBehavior: 'inclusive',
      republish: true,
    });
    expect(backends.billing?.mappings[0]?.taxBehavior).toBe('inclusive');
  });

  it('marks a linked price whose tax differs, on the prices tab', async () => {
    await openConsole(
      '/default/payments/prices',
      connected({ taxHandling: 'provider_tax', priceTaxBehavior: 'exclusive' }),
    );
    await screen.findByText('price_by_hand');
    expect(await screen.findByText('Tax differs from the settings')).toBeTruthy();
    expect(within(rowOf('price_by_hand')).getByText('Tax differs from the settings')).toBeTruthy();
  });

  it('sets the default tax code and one product’s own', async () => {
    const backends = connected();
    const view = await openConsole('/default/payments/tax', backends);
    await view.user.selectOptions(await screen.findByLabelText('Default code'), 'txcd_10103001');
    await waitFor(() => expect(backends.billing?.defaultTaxCode).toBe('txcd_10103001'));
    await view.user.selectOptions(screen.getByLabelText('Team'), 'txcd_10000000');
    await waitFor(() => expect(backends.billing?.taxCodes['prod_team']).toBe('txcd_10000000'));
  });

  it('asks to connect a provider when the connection went meanwhile', async () => {
    const backends = connected();
    backends.fail('GET /v1/admin/billing/tax', {
      status: 409,
      body: { code: 'BILLING_NOT_CONFIGURED', message: '' },
    });
    await openConsole('/default/payments/tax', backends);
    expect(
      await screen.findByText(
        'Connect a payment provider in the Provider tab first: tax is set for each connected account.',
      ),
    ).toBeTruthy();
  });

  it('asks to connect a provider first', async () => {
    await openConsole(
      '/default/payments/tax',
      createBackends({ platformUrl: null, instanceSession: 'owner@example.test' }),
    );
    expect(
      await screen.findByText(
        'Connect a payment provider in the Provider tab first: tax is set for each connected account.',
      ),
    ).toBeTruthy();
  });
});
