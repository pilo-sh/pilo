import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import type { Backends } from '@/testing/backends.types';
import { openConsole } from '@/testing/console';

afterEach(() => vi.unstubAllGlobals());

const list = 'GET /v1/admin/early-access/requests';

function request(patch: object = {}) {
  return {
    id: 'ear_ada',
    email: 'ada@acme.test',
    status: 'pending',
    profile: null,
    locale: 'en',
    referralCode: 'ADA1',
    referredByCode: null,
    referrals: 0,
    idea: 'A tool',
    blocker: null,
    invitedAt: null,
    declinedAt: null,
    createdAt: '2026-12-20T09:00:00.000Z',
    updatedAt: '2026-12-20T09:00:00.000Z',
    ...patch,
  };
}

function withRequest(answers: object[]): Backends {
  const backends = createBackends({ platformUrl: null, instanceSession: 'owner@example.test' });
  for (const body of answers) backends.fail(list, { status: 200, body });
  backends.fail('GET /v1/admin/early-access/profiles', { status: 200, body: { items: [] } }, 5);
  return backends;
}

async function openRequest(backends: Backends) {
  const view = await openConsole('/default/growth/early-access', backends);
  await view.user.click(await screen.findByText('ada@acme.test'));
  return { view, sheet: await screen.findByRole('dialog') };
}

describe('declining and deleting early access requests (#522)', () => {
  it('declines a pending request', async () => {
    const backends = withRequest([{ items: [request()], pageInfo: { nextCursor: null } }]);
    const route = 'POST /v1/admin/early-access/requests/ear_ada/decline';
    backends.fail(route, { status: 204 });
    const { view, sheet } = await openRequest(backends);
    await view.user.click(within(sheet).getByRole('button', { name: 'Decline' }));
    await vi.waitFor(() => expect(backends.callsTo(route)).toHaveLength(1));
  });

  it('shows a declined request with its date, and offers no second decline', async () => {
    const backends = withRequest([
      {
        items: [request({ status: 'declined', declinedAt: '2026-12-27T10:00:00.000Z' })],
        pageInfo: { nextCursor: null },
      },
    ]);
    const { sheet } = await openRequest(backends);
    expect(within(sheet).getByText('Declined', { selector: 'dt' })).toBeTruthy();
    expect(within(sheet).queryByRole('button', { name: 'Decline' })).toBeNull();
    expect(within(sheet).getByRole('button', { name: 'Invite' })).toBeTruthy();
  });

  it('deletes a request after asking', async () => {
    const backends = withRequest([
      {
        items: [request({ status: 'invited', invitedAt: '2026-12-21T09:00:00.000Z' })],
        pageInfo: { nextCursor: null },
      },
    ]);
    const route = 'DELETE /v1/admin/early-access/requests/ear_ada';
    backends.fail(route, { status: 204 });
    const { view, sheet } = await openRequest(backends);
    expect(within(sheet).queryByRole('button', { name: 'Decline' })).toBeNull();
    await view.user.click(within(sheet).getByRole('button', { name: 'Delete' }));
    const ask = await screen.findByRole('alertdialog', {
      name: 'Delete the request of ada@acme.test?',
    });
    expect(within(ask).getByText(/personal data/)).toBeTruthy();
    await view.user.click(within(ask).getByRole('button', { name: 'Delete request' }));
    await vi.waitFor(() => expect(backends.callsTo(route)).toHaveLength(1));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
