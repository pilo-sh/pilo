import { describe, expect, it } from 'vitest';
import {
  WebhookEndpointNotFoundError,
  WebhookEndpointsLimitError,
  WebhookUrlRefusedError,
} from '../domain/errors.js';
import { WEBHOOK_ENDPOINTS_MAX } from '../domain/webhooks.constants.js';
import { ManageWebhookEndpoints } from './manage-webhook-endpoints.js';
import { ManageWebhookSettings } from './manage-webhook-settings.js';
import { InMemoryWebhookEndpoints, InMemoryWebhookSettings, ReversibleCipher } from './testing.js';

const now = new Date('2026-12-02T10:00:00Z');

function setup() {
  const endpoints = new InMemoryWebhookEndpoints();
  const settingsStore = new InMemoryWebhookSettings();
  const cipher = new ReversibleCipher();
  return {
    endpoints,
    cipher,
    manage: new ManageWebhookEndpoints(endpoints, settingsStore, cipher, () => now),
    settings: new ManageWebhookSettings(settingsStore, () => now),
  };
}

const input = { url: 'https://api.example.com/events', eventTypes: ['subscription.started'] };

describe('ManageWebhookEndpoints', () => {
  it('registers an endpoint and shows its secret once, encrypted at rest', async () => {
    const { endpoints, cipher, manage } = setup();
    const { endpoint, secret } = await manage.create(input);
    expect(secret).toMatch(/^whsec_/);
    const stored = endpoints.rows.get(endpoint.id);
    expect(stored?.encryptedSecret).not.toContain(secret);
    expect(cipher.decrypt(stored?.encryptedSecret ?? '')).toBe(secret);
    expect(endpoint.id).toMatch(/^whe_/);
    expect((await manage.list()).map((item) => item.id)).toEqual([endpoint.id]);
  });

  it('rotates the secret: the previous one is gone', async () => {
    const { endpoints, cipher, manage } = setup();
    const created = await manage.create(input);
    const rotated = await manage.rotateSecret(created.endpoint.id);
    expect(rotated.secret).not.toBe(created.secret);
    expect(cipher.decrypt(endpoints.rows.get(created.endpoint.id)?.encryptedSecret ?? '')).toBe(
      rotated.secret,
    );
  });

  it('checks a new URL against the settings, and knows no unknown endpoint', async () => {
    const { manage, settings } = setup();
    const { endpoint } = await manage.create(input);
    await expect(manage.update(endpoint.id, { url: 'http://localhost:4000' })).rejects.toThrow(
      WebhookUrlRefusedError,
    );
    await settings.update({ allowPrivateAddresses: true });
    const local = await manage.update(endpoint.id, { url: 'http://localhost:4000/events' });
    expect(local.toState().url).toBe('http://localhost:4000/events');
    await expect(manage.get('whe_unknown')).rejects.toThrow(WebhookEndpointNotFoundError);
    await manage.delete(endpoint.id);
    await expect(manage.delete(endpoint.id)).rejects.toThrow(WebhookEndpointNotFoundError);
  });

  it('keeps at most the limit of endpoints', async () => {
    const { manage } = setup();
    await Promise.all(Array.from({ length: WEBHOOK_ENDPOINTS_MAX }, () => manage.create(input)));
    await expect(manage.create(input)).rejects.toThrow(WebhookEndpointsLimitError);
  });
});

describe('ManageWebhookSettings', () => {
  it('refuses private addresses until allowed', async () => {
    const { settings } = setup();
    expect(await settings.get()).toEqual({ allowPrivateAddresses: false, updatedAt: null });
    expect(await settings.update({ allowPrivateAddresses: true })).toEqual({
      allowPrivateAddresses: true,
      updatedAt: now,
    });
  });
});
