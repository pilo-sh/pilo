import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import { openConsole } from '@/testing/console';

afterEach(() => vi.unstubAllGlobals());

function owner() {
  return createBackends({ platformUrl: null, instanceSession: 'owner@example.test' });
}

describe('the restricted key permissions (#466)', () => {
  it('asks for Invoices read, after Coupons', async () => {
    await openConsole('/default/payments/connect?provider=stripe', owner());
    const sheet = await screen.findByRole('dialog');
    const list = (await within(sheet).findByText('Permissions to give the restricted key'))
      .parentElement as HTMLElement;
    const items = within(list)
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    expect(items).toContain('Invoices (read)');
    expect(items.indexOf('Invoices (read)')).toBe(items.indexOf('Coupons (write)') + 1);
  });

  it('names Invoices when the key lacks it', async () => {
    const backends = owner();
    backends.fail('PUT /v1/admin/billing/provider', {
      status: 422,
      body: {
        code: 'PROVIDER_CREDENTIALS_INSUFFICIENT',
        message: '',
        details: { permissions: ['invoices'] },
      },
    });
    const view = await openConsole('/default/payments/connect?provider=stripe', backends);
    const sheet = await screen.findByRole('dialog');
    await view.user.type(within(sheet).getByLabelText(/Secret key|restricted key/i), 'rk_test_x');
    await view.user.type(
      within(sheet).getByLabelText('Webhook base URL'),
      'https://api.example.test',
    );
    await view.user.click(within(sheet).getByRole('button', { name: 'Check and connect' }));
    const alert = await within(sheet).findByText('This key is missing permissions');
    const refusal = alert.closest('[role="alert"]') as HTMLElement;
    expect(within(refusal).getByText('Invoices (read)')).toBeTruthy();
  });
});
