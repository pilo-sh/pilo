import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import type { Backends } from '@/testing/backends.types';
import { openConsole } from '@/testing/console';

afterEach(() => vi.unstubAllGlobals());

const read = 'GET /v1/admin/me/notifications';
const write = 'PUT /v1/admin/me/notifications';
const off = {
  'subscription.started': false,
  'subscription.renewed': false,
  'subscription.canceled': false,
  'subscription.past_due': false,
  'purchase.completed': false,
  'purchase.refunded': false,
};

function withNotifications(smtp: boolean): Backends {
  const backends = createBackends({ platformUrl: null, instanceSession: 'owner@example.test' });
  backends.fail(read, { status: 200, body: { events: off } });
  backends.fail('GET /v1/admin/email/settings', { status: 200, body: { configured: smtp } });
  return backends;
}

describe('my sales notifications (#544)', () => {
  it('turns on the events chosen and keeps what the API stored', async () => {
    const backends = withNotifications(true);
    const chosen = { ...off, 'subscription.canceled': true, 'subscription.past_due': true };
    backends.fail(write, { status: 200, body: { events: chosen } });
    const view = await openConsole('/default/account/notifications', backends);
    const cancellation = await screen.findByRole('switch', { name: 'Cancellation' });
    expect(cancellation.getAttribute('aria-checked')).toBe('false');
    await view.user.click(cancellation);
    await view.user.click(screen.getByRole('switch', { name: 'Failed payment' }));
    await view.user.click(screen.getByRole('button', { name: 'Save' }));
    await vi.waitFor(() => expect(backends.callsTo(write)).toHaveLength(1));
    expect(backends.callsTo(write)[0]?.body).toEqual({ events: chosen });
    await vi.waitFor(() =>
      expect(
        screen.getByRole('switch', { name: 'Cancellation' }).getAttribute('aria-checked'),
      ).toBe('true'),
    );
    expect(screen.queryByText(/No email server is set/)).toBeNull();
  });

  it('says nothing is sent without an email server', async () => {
    await openConsole('/default/account/notifications', withNotifications(false));
    expect(await screen.findByText(/No email server is set/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Set up emails' })).toBeTruthy();
  });
});
