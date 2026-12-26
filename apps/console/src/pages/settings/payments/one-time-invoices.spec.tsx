import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import type { Backends, StubBilling } from '@/testing/backends.types';
import { openConsole } from '@/testing/console';

afterEach(() => vi.unstubAllGlobals());

const SETTINGS = 'PUT /v1/admin/billing/settings';
const STORED = {
  successUrlTemplate: null,
  cancelUrlTemplate: null,
  portalReturnUrlTemplate: null,
  checkoutLinkUrlTemplate: null,
  gracePeriodDays: 3,
  refundPolicy: 'RECORD_ONLY',
  cancellationTiming: 'END_OF_PERIOD',
  oneTimePurchaseInvoices: false,
  invoiceIssuer: null,
  updatedAt: null,
};

function connected(billing: Partial<StubBilling> = {}): Backends {
  const backends = createBackends({ platformUrl: null, instanceSession: 'owner@example.test' });
  backends.billing = {
    products: [],
    mappings: [],
    taxHandling: 'none',
    priceTaxBehavior: null,
    providerTax: 'READY',
    missing: [],
    defaultTaxCode: null,
    taxCodes: {},
    publishFailures: {},
    providerProducts: [],
    importFailures: {},
    ...billing,
  };
  backends.fail('GET /v1/admin/billing/settings', { status: 200, body: STORED }, 10);
  return backends;
}

async function openInvoices(backends: Backends) {
  const view = await openConsole('/default/payments/settings', backends);
  const title = await screen.findByText('Invoices for one-time purchases');
  return { view, card: title.closest('form') as HTMLElement };
}

describe('invoices for one-time purchases (#509)', () => {
  it('turns them on with an issuer, empty optional fields as null', async () => {
    const backends = connected();
    backends.fail(SETTINGS, { status: 200, body: { ...STORED, oneTimePurchaseInvoices: true } });
    const { view, card } = await openInvoices(backends);
    expect(within(card).getByText(/Invoicing rates/)).toBeTruthy();
    expect(within(card).getByText(/Successful payments/)).toBeTruthy();
    await view.user.click(within(card).getByRole('switch', { name: 'Invoice one-time purchases' }));
    await view.user.type(within(card).getByLabelText('Legal name'), '  Acme SAS ');
    await view.user.type(
      within(card).getByLabelText('Address'),
      '1 rue de Paris{Enter}75001 Paris',
    );
    await view.user.type(within(card).getByLabelText('Tax ID (optional)'), 'TVA FR12345678901');
    await view.user.click(within(card).getByRole('button', { name: 'Save' }));
    await vi.waitFor(() => expect(backends.callsTo(SETTINGS)).toHaveLength(1));
    expect(backends.callsTo(SETTINGS)[0]?.body).toEqual({
      oneTimePurchaseInvoices: true,
      invoiceIssuer: {
        legalName: 'Acme SAS',
        address: '1 rue de Paris\n75001 Paris',
        taxId: 'TVA FR12345678901',
        legalNotice: null,
      },
    });
  });

  it('asks for the issuer before turning them on', async () => {
    const backends = connected();
    const { view, card } = await openInvoices(backends);
    await view.user.click(within(card).getByRole('switch', { name: 'Invoice one-time purchases' }));
    await view.user.click(within(card).getByRole('button', { name: 'Save' }));
    expect(await within(card).findAllByText('Required to issue invoices.')).toHaveLength(2);
    expect(backends.callsTo(SETTINGS)).toHaveLength(0);
  });

  it('says the setting does nothing under a merchant of record', async () => {
    const { card } = await openInvoices(
      connected({ taxHandling: 'merchant_of_record', priceTaxBehavior: 'inclusive' }),
    );
    expect(await within(card).findByText(/merchant of record/)).toBeTruthy();
  });
});
