import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import { openConsole } from '@/testing/console';

afterEach(() => vi.unstubAllGlobals());

const EVENT_TYPES = [
  'subscription.created',
  'subscription.canceled',
  'purchase.completed',
  'member.added',
  'member.removed',
  'organization.created',
];

describe('choosing the events of a new webhook endpoint', () => {
  it('shows every family folded, with what is chosen in each', async () => {
    const backends = createBackends({ platformUrl: null, instanceSession: 'owner@example.test' });
    backends.fail('GET /v1/admin/webhooks/event-types', {
      status: 200,
      body: { items: EVENT_TYPES },
    });
    const view = await openConsole('/default/webhooks/new', backends);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Pilo sends each event/)).toBeTruthy();

    // The last families are there at once, without scrolling through the first ones' events.
    const members = await within(dialog).findByRole('group', { name: 'member.*' });
    expect(within(dialog).getByRole('group', { name: 'organization.*' })).toBeTruthy();
    expect(within(members).getByText('0 of 2')).toBeTruthy();
    expect(within(members).queryByRole('checkbox')).toBeNull();

    await view.user.click(within(members).getByRole('button', { name: /member\.\*/ }));
    await view.user.click(within(members).getByRole('checkbox', { name: /member\.added/ }));
    expect(within(members).getByText('1 of 2')).toBeTruthy();

    await view.user.click(within(dialog).getByRole('button', { name: /Select all.*organization/ }));
    expect(
      within(within(dialog).getByRole('group', { name: 'organization.*' })).getByText('1 of 1'),
    ).toBeTruthy();
  });
});
