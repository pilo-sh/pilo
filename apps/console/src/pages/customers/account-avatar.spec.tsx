import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import type { Backends, StubAccount } from '@/testing/backends.types';
import { openConsole } from '@/testing/console';

afterEach(() => vi.unstubAllGlobals());

const removal = 'DELETE /v1/admin/accounts/acc_ada/avatar';

function withAccount(account: Partial<StubAccount> = {}): Backends {
  const backends = createBackends({ platformUrl: null, instanceSession: 'owner@example.test' });
  backends.accounts.push({
    id: 'acc_ada',
    email: 'ada@acme.test',
    firstName: 'Ada',
    avatarUrl: '/v1/account-avatars/avt_one',
    ...account,
  });
  return backends;
}

async function openSheet(backends: Backends) {
  const view = await openConsole('/default/customers/accounts', backends);
  const row = await screen.findByRole('button', { name: /Ada/ });
  // The row's photo: an uploaded one is a path of the API, taken as is.
  expect(row.querySelector('img')?.getAttribute('src')).toBe(
    backends.accounts[0]?.avatarUrl ?? undefined,
  );
  await view.user.click(row);
  return { view, sheet: await screen.findByRole('dialog') };
}

describe('account photos (ADR-027)', () => {
  it('shows the photo, and removes it after asking', async () => {
    const backends = withAccount();
    const { view, sheet } = await openSheet(backends);
    expect(sheet.querySelector('img')?.getAttribute('src')).toBe('/v1/account-avatars/avt_one');
    await view.user.click(within(sheet).getByRole('button', { name: 'Remove the photo' }));
    const ask = await screen.findByRole('alertdialog');
    expect(within(ask).getByText('Remove the photo of ada@acme.test?')).toBeTruthy();
    await view.user.click(within(ask).getByRole('button', { name: 'Remove the photo' }));
    await waitFor(() => expect(backends.callsTo(removal)).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    const open = screen.getByRole('dialog');
    expect(open.querySelector('img')).toBeNull();
    expect(within(open).queryByRole('button', { name: 'Remove the photo' })).toBeNull();
  });

  it('offers nothing to remove without a photo', async () => {
    const { sheet } = await openSheet(withAccount({ avatarUrl: null }));
    expect(within(sheet).queryByRole('button', { name: 'Remove the photo' })).toBeNull();
  });
});
