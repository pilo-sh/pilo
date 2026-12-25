import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import type { Backends, StubAdminKey, StubAuditEvent } from '@/testing/backends.types';
import { openConsole } from '@/testing/console';
import { scopesOf } from './admin-keys.rules';

afterEach(() => vi.unstubAllGlobals());

function owner(): Backends {
  return createBackends({ platformUrl: null, instanceSession: 'owner@example.test' });
}

function key(patch: Partial<StubAdminKey> = {}): StubAdminKey {
  return {
    id: 'adk_ci',
    name: 'CI deploy',
    prefix: 'pak_ci',
    scopes: ['admin.catalog.read', 'admin.catalog.write'],
    usableScopes: ['admin.catalog.read', 'admin.catalog.write'],
    status: 'active',
    createdBy: null,
    createdAt: '2026-12-01T09:00:00.000Z',
    expiresAt: null,
    lastUsedAt: null,
    revokedAt: null,
    ...patch,
  };
}

function event(id: string, patch: Partial<StubAuditEvent> = {}): StubAuditEvent {
  return {
    id,
    occurredAt: '2026-12-10T10:00:00.000Z',
    event: 'admin.operation',
    action: 'POST /v1/admin/catalog/products',
    resource: '/v1/admin/catalog/products',
    result: 'success',
    status: 201,
    requestId: `req_${id}`,
    requiredScope: 'admin.catalog.write',
    actor: null,
    details: {},
    ...patch,
  };
}

describe('admin keys', () => {
  it('creates a key with the access chosen by area, and shows its secret once', async () => {
    const backends = owner();
    const view = await openConsole('/default/admin-keys', backends);
    await view.user.click(await screen.findByRole('link', { name: 'Create an admin key' }));
    const sheet = await screen.findByRole('dialog');
    await view.user.type(within(sheet).getByLabelText('Name'), 'CI deploy');
    await view.user.selectOptions(within(sheet).getByLabelText('Catalog'), 'write');
    for (const area of [
      'Payments',
      'Subscriptions',
      'Identity and accounts',
      'Organizations and projects',
      'Usage and credits',
      'Early access and contact',
      'Emails',
      'Webhooks',
      'Application data',
      'API keys',
      'Audit log',
    ]) {
      await view.user.selectOptions(within(sheet).getByLabelText(area), 'none');
    }
    await view.user.click(within(sheet).getByRole('button', { name: 'Create the key' }));

    expect(await screen.findByText('pak_adk_1_secret')).toBeTruthy();
    expect(backends.callsTo('POST /v1/admin/admin-keys')[0]?.body).toEqual({
      name: 'CI deploy',
      scopes: ['admin.catalog.read', 'admin.catalog.write'],
    });
    await view.user.click(screen.getByLabelText('I have stored the key'));
    await view.user.click(screen.getByRole('button', { name: 'Done' }));
    expect(await screen.findByText('Catalog (write)')).toBeTruthy();
  });

  it('says which scopes a key cannot use now, beyond its creator’s role', async () => {
    const backends = owner();
    backends.adminKeys.push(key({ usableScopes: ['admin.catalog.read'] }));
    await openConsole('/default/admin-keys', backends);
    expect(
      await screen.findByText('Not usable now, beyond its creator’s role: admin.catalog.write'),
    ).toBeTruthy();
  });

  it('revokes a key, which stays listed', async () => {
    const backends = owner();
    backends.adminKeys.push(key());
    const view = await openConsole('/default/admin-keys', backends);
    await view.user.click(await screen.findByRole('button', { name: /Revoke: CI deploy/ }));
    await view.user.click(await screen.findByRole('button', { name: 'Revoke the key' }));
    expect(await screen.findByText('Revoked')).toBeTruthy();
    expect(backends.callsTo('DELETE /v1/admin/admin-keys/adk_ci')).toHaveLength(1);
  });

  it('lists both pages in the settings menu’s Access group', async () => {
    await openConsole('/default/admin-keys', owner());
    const menu = await screen.findByRole('navigation', { name: 'Settings' });
    expect(within(menu).getByRole('link', { name: 'Admin keys' })).toBeTruthy();
    expect(within(menu).getByRole('link', { name: 'Audit log' })).toBeTruthy();
  });
});

describe('the audit log', () => {
  it('names who acted, filters by event and reads the next page', async () => {
    const backends = owner();
    backends.adminKeys.push(key());
    backends.auditEvents.push(
      event('aud_3', { actor: { credential: 'admin_key', tokenId: 'adk_ci', actor: 'pak_ci' } }),
      event('aud_2', {
        event: 'admin.access_denied',
        action: 'DELETE /v1/admin/catalog/products/{product}',
        result: 'failure',
        status: 403,
      }),
      event('aud_1', { event: 'admin_key.created', action: 'POST /v1/admin/admin-keys' }),
    );
    const view = await openConsole('/default/audit-log', backends);
    expect(await screen.findByText(/CI deploy, key of/)).toBeTruthy();
    expect(screen.getByText('Failed · 403')).toBeTruthy();
    expect(screen.queryByText('POST /v1/admin/admin-keys')).toBeNull();
    await view.user.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('POST /v1/admin/admin-keys')).toBeTruthy();

    await view.user.selectOptions(screen.getByLabelText('Event'), 'admin.access_denied');
    await waitFor(() => expect(screen.queryByText(/CI deploy, key of/)).toBeNull());
    expect(
      backends
        .callsTo('GET /v1/admin/audit-log')
        .some((call) => call.url.includes('event=admin.access_denied')),
    ).toBe(true);
  });

  it('offers the admin events on a self-hosted instance, and shows an unknown event as it is', async () => {
    const backends = owner();
    backends.auditEvents.push(event('aud_1', { event: 'admin.something_new' }));
    await openConsole('/default/audit-log', backends);
    expect(await screen.findByText('admin.something_new')).toBeTruthy();
    const filter = screen.getByLabelText('Event');
    expect(within(filter).getByRole('option', { name: 'admin.role_changed' })).toBeTruthy();
  });

  it('opens an event in full', async () => {
    const backends = owner();
    backends.auditEvents.push(event('aud_1', { details: { productId: 'prd_1' } }));
    const view = await openConsole('/default/audit-log', backends);
    await view.user.click(await screen.findByText('POST /v1/admin/catalog/products'));
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByText('req_aud_1')).toBeTruthy();
    expect(within(sheet).getByText('admin.catalog.write')).toBeTruthy();
    expect(within(sheet).getByText(/"productId": "prd_1"/)).toBeTruthy();
  });
});

describe('the admin key areas (#505)', () => {
  it('gives the webhooks scopes, the API accepts them on a key', () => {
    expect(scopesOf({ webhooks: 'write' })).toEqual([
      'admin.webhooks.read',
      'admin.webhooks.manage',
    ]);
    expect(scopesOf({ webhooks: 'read' })).toEqual(['admin.webhooks.read']);
  });
});
