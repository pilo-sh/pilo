import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import type { Backends, StubBilling } from '@/testing/backends.types';
import { openConsole } from '@/testing/console';

afterEach(() => vi.unstubAllGlobals());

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
  return backends;
}

const registered = 'https://api.example.test/v1/billing/webhooks/stripe/stripe-main';

describe('the webhook address (#459)', () => {
  it('shows the address the provider holds, never this console’s origin', async () => {
    await openConsole('/default/payments', connected({ webhookUrl: registered }));
    expect(await screen.findByText(registered)).toBeTruthy();
    expect(screen.queryByText(new RegExp(window.location.origin))).toBeNull();
    expect(screen.getByRole('button', { name: 'Copy' })).toBeTruthy();
  });

  it('shows the path alone when the API does not know the address', async () => {
    await openConsole('/default/payments', connected());
    expect(await screen.findByText('/v1/billing/webhooks/stripe-main')).toBeTruthy();
    expect(
      screen.getByText(
        'Stripe receives this path under the base address given when the account was connected.',
      ),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Copy' })).toBeNull();
  });

  it('prefills the connect form with the API’s address, and says what Stripe will receive', async () => {
    await openConsole(
      '/default/payments/connect?provider=stripe',
      connected({ webhookUrl: registered }),
    );
    const sheet = await screen.findByRole('dialog');
    await within(sheet).findByText('Advanced');
    const advanced = within(sheet).getByText('Advanced');
    advanced.click();
    const base = (await within(sheet).findByLabelText('Webhook base URL')) as HTMLInputElement;
    expect(base.value).toBe('https://api.example.test');
    expect(
      within(sheet).getByText(
        /Stripe will receive: https:\/\/api\.example\.test\/v1\/billing\/webhooks\/stripe\/…/,
      ),
    ).toBeTruthy();
  });

  it('leaves the base empty without a known address, and opens it', async () => {
    await openConsole('/default/payments/connect?provider=stripe', connected());
    const sheet = await screen.findByRole('dialog');
    const base = (await within(sheet).findByLabelText('Webhook base URL')) as HTMLInputElement;
    expect(base.value).toBe('');
    expect(base.placeholder).toBe('https://<API address>');
  });
});
