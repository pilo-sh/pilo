import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import type { Backends } from '@/testing/backends.types';
import { openConsole } from '@/testing/console';

afterEach(() => vi.unstubAllGlobals());

const update = 'PATCH /v1/admin/api-keys/key_web';
const key = {
  id: 'key_web',
  name: 'Web backend',
  prefix: 'pk_live_ab',
  scopes: ['auth.flows', 'data.notes.read'],
  createdAt: '2026-12-01T10:00:00.000Z',
  expiresAt: null,
  lastUsedAt: null,
  revokedAt: null,
};

function withKeys(): Backends {
  const backends = createBackends({ platformUrl: null, instanceSession: 'owner@example.test' });
  backends.fail('GET /v1/admin/api-keys', {
    status: 200,
    body: {
      items: [
        key,
        { ...key, id: 'key_old', name: 'Old backend', revokedAt: '2026-12-10T10:00:00.000Z' },
      ],
    },
  });
  return backends;
}

describe('editing an API key (#28)', () => {
  it('sends the new name and the whole list of scopes, keeping those the picker does not offer', async () => {
    const backends = withKeys();
    backends.fail(update, { status: 200, body: { ...key, name: 'Web', scopes: [] } });
    const view = await openConsole('/default/api-keys', backends);
    await view.user.click(await screen.findByRole('button', { name: 'Edit: Web backend' }));
    expect(screen.queryByRole('button', { name: 'Edit: Old backend' })).toBeNull();
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByText('data.notes.read')).toBeTruthy();
    const name = within(sheet).getByRole('textbox', { name: 'Name' });
    await view.user.clear(name);
    await view.user.type(name, 'Web');
    await view.user.click(within(sheet).getByRole('checkbox', { name: /^billing\.read/ }));
    await view.user.click(within(sheet).getByRole('button', { name: 'Save the key' }));
    await vi.waitFor(() => expect(backends.callsTo(update)).toHaveLength(1));
    expect(backends.callsTo(update)[0]?.body).toEqual({
      name: 'Web',
      scopes: ['auth.flows', 'billing.read', 'data.notes.read'],
    });
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('sends only the name when the scopes stay, and says when the key was revoked meanwhile', async () => {
    const backends = withKeys();
    backends.fail(update, { status: 409, body: { code: 'API_KEY_REVOKED' } });
    const view = await openConsole('/default/api-keys', backends);
    await view.user.click(await screen.findByRole('button', { name: 'Edit: Web backend' }));
    const sheet = await screen.findByRole('dialog');
    await view.user.type(within(sheet).getByRole('textbox', { name: 'Name' }), ' 2');
    await view.user.click(within(sheet).getByRole('button', { name: 'Save the key' }));
    await vi.waitFor(() => expect(backends.callsTo(update)).toHaveLength(1));
    expect(backends.callsTo(update)[0]?.body).toEqual({ name: 'Web backend 2' });
    expect(
      await within(sheet).findByText('This key is revoked: it can no longer change.'),
    ).toBeTruthy();
  });
});
