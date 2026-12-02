import { createDatabaseConnection } from '@pilo/database';
import { testDatabaseUrl, truncateAllTables } from '@pilo/testing';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { WebhookEndpoint } from '../domain/webhook-endpoint.js';
import { PostgresWebhookEndpointRepository } from './postgres-webhook-endpoint.repository.js';
import { PostgresWebhookSettingsRepository } from './postgres-webhook-settings.repository.js';

const now = new Date('2026-12-02T10:00:00.000Z');
const later = new Date('2026-12-02T11:00:00.000Z');

function endpointAt(id: string, createdAt: Date) {
  return WebhookEndpoint.create({
    id,
    url: 'https://api.example.com/events',
    eventTypes: ['subscription.started', 'purchase.completed'],
    encryptedSecret: 'encrypted',
    now: createdAt,
  });
}

describe('PostgresWebhookEndpointRepository', () => {
  const { pool, db } = createDatabaseConnection({ url: testDatabaseUrl(), poolMax: 2 });
  const endpoints = new PostgresWebhookEndpointRepository(db);

  beforeEach(() => truncateAllTables(pool));
  afterAll(() => pool.end());

  it('stores, changes and deletes endpoints, oldest first', async () => {
    await endpoints.save(endpointAt('whe_2', later));
    await endpoints.save(endpointAt('whe_1', now));
    expect((await endpoints.list()).map((endpoint) => endpoint.id)).toEqual(['whe_1', 'whe_2']);
    await expect(endpoints.count()).resolves.toBe(2);

    const endpoint = await endpoints.find('whe_1');
    endpoint?.change({ enabled: false, eventTypes: ['checkout.expired'] }, later);
    if (endpoint) {
      await endpoints.save(endpoint);
    }
    expect((await endpoints.find('whe_1'))?.toState()).toEqual({
      id: 'whe_1',
      url: 'https://api.example.com/events',
      description: null,
      eventTypes: ['checkout.expired'],
      encryptedSecret: 'encrypted',
      enabled: false,
      disabledReason: 'MANUAL',
      failingSince: null,
      createdAt: now,
      updatedAt: later,
    });
    await expect(endpoints.delete('whe_1')).resolves.toBe(true);
    await expect(endpoints.delete('whe_1')).resolves.toBe(false);
    await expect(endpoints.find('whe_1')).resolves.toBeNull();
  });
});

describe('PostgresWebhookSettingsRepository', () => {
  const { pool, db } = createDatabaseConnection({ url: testDatabaseUrl(), poolMax: 2 });
  const settings = new PostgresWebhookSettingsRepository(db);

  beforeEach(() => truncateAllTables(pool));
  afterAll(() => pool.end());

  it('refuses private addresses until the admin allows them', async () => {
    await expect(settings.get()).resolves.toEqual({
      allowPrivateAddresses: false,
      updatedAt: null,
    });
    await settings.save({ allowPrivateAddresses: true, updatedAt: now });
    await settings.save({ allowPrivateAddresses: true, updatedAt: later });
    await expect(settings.get()).resolves.toEqual({
      allowPrivateAddresses: true,
      updatedAt: later,
    });
  });
});
