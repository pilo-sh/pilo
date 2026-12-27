import { createDatabaseConnection, DEFAULT_APPLICATION_ID } from '@pilo/database';
import { testDatabaseUrl, truncateAllTables } from '@pilo/testing';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { WebhookDelivery } from '../domain/webhook-delivery.js';
import { WebhookEndpoint } from '../domain/webhook-endpoint.js';
import { PostgresWebhookDeliveryLog } from './postgres-webhook-delivery-log.js';
import { PostgresWebhookDeliveryStore } from './postgres-webhook-delivery.store.js';
import { PostgresWebhookEndpointRepository } from './postgres-webhook-endpoint.repository.js';
import { PostgresWebhookEventFeed } from './postgres-webhook-event-feed.js';
import { PostgresWebhookOutbox } from './postgres-webhook-outbox.js';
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

function fanOutAll(event: { id: string }, targets: WebhookEndpoint[]) {
  return targets.map((target) =>
    WebhookDelivery.create({
      id: `whd_${event.id}_${target.id}`,
      eventId: event.id,
      endpointId: target.id,
      now,
    }),
  );
}

describe('PostgresWebhookEndpointRepository', () => {
  const { pool, db } = createDatabaseConnection(
    { url: testDatabaseUrl(), poolMax: 2 },
    {
      // Repositories called outside any application, as fixtures are (#324).
      outsideAnyApplication: DEFAULT_APPLICATION_ID,
    },
  );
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
  const { pool, db } = createDatabaseConnection(
    { url: testDatabaseUrl(), poolMax: 2 },
    {
      // Repositories called outside any application, as fixtures are (#324).
      outsideAnyApplication: DEFAULT_APPLICATION_ID,
    },
  );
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

describe('PostgresWebhookDeliveryStore and PostgresWebhookOutbox', () => {
  const { pool, db } = createDatabaseConnection(
    { url: testDatabaseUrl(), poolMax: 3 },
    {
      // Repositories called outside any application, as fixtures are (#324).
      outsideAnyApplication: DEFAULT_APPLICATION_ID,
    },
  );
  const endpoints = new PostgresWebhookEndpointRepository(db);
  const store = new PostgresWebhookDeliveryStore(db);
  const outbox = new PostgresWebhookOutbox();
  const day = 86_400_000;

  beforeEach(() => truncateAllTables(pool));
  afterAll(() => pool.end());

  it('writes events only with a committed transaction', async () => {
    await expect(
      db.transaction(async (tx) => {
        await outbox.record(tx, { type: 'purchase.completed', data: {}, occurredAt: now });
        throw new Error('rolled back');
      }),
    ).rejects.toThrow('rolled back');
    await db.transaction((tx) =>
      outbox.record(tx, {
        type: 'purchase.completed',
        data: { purchaseId: 'pur_1' },
        occurredAt: now,
      }),
    );
    const { rows } = await pool.query('select id, type, data from webhook_events');
    expect(rows).toEqual([
      {
        id: expect.stringMatching(/^evt_/),
        type: 'purchase.completed',
        data: { purchaseId: 'pur_1' },
      },
    ]);
    await expect(
      outbox.record(db, { type: 'user.created', data: {}, occurredAt: now }),
    ).rejects.toThrow('Unknown event type');
  });

  it('fans out once, claims, records attempts and disables a failing endpoint', async () => {
    await endpoints.save(endpointAt('whe_1', now));
    const disabled = endpointAt('whe_2', now);
    disabled.change({ enabled: false }, now);
    await endpoints.save(disabled);
    await outbox.record(db, { type: 'purchase.completed', data: {}, occurredAt: now });

    await expect(store.dispatch(10, fanOutAll)).resolves.toBe(1);
    await expect(store.dispatch(10, fanOutAll)).resolves.toBe(0);
    const { rows: deliveries } = await pool.query('select endpoint_id from webhook_deliveries');
    expect(deliveries).toEqual([{ endpoint_id: 'whe_1' }]);

    const until = new Date(now.getTime() + 120_000);
    const [deliveryId] = await store.claimDue(now, until, 10);
    expect(deliveryId).toBeDefined();
    await expect(store.claimDue(now, until, 10)).resolves.toEqual([]);

    const loaded = await store.load(deliveryId!);
    expect(loaded?.event.type).toBe('purchase.completed');
    expect(loaded?.endpoint.id).toBe('whe_1');
    expect(loaded?.delivery.toState().nextAttemptAt).toEqual(until);

    const delivery = loaded!.delivery;
    const outcome = { httpStatus: 500, error: null, durationMs: 30 };
    delivery.record(outcome, now);
    await store.record({
      delivery,
      endpointId: 'whe_1',
      attempt: { id: 'wha_1', deliveryId: delivery.id, attemptedAt: now, ...outcome },
      succeeded: false,
      now,
      disableIfFailingSince: new Date(now.getTime() - 5 * day),
    });
    expect((await endpoints.find('whe_1'))?.toState()).toMatchObject({
      enabled: true,
      failingSince: now,
    });

    const fiveDaysLater = new Date(now.getTime() + 5 * day);
    delivery.record(outcome, fiveDaysLater);
    await store.record({
      delivery,
      endpointId: 'whe_1',
      attempt: { id: 'wha_2', deliveryId: delivery.id, attemptedAt: fiveDaysLater, ...outcome },
      succeeded: false,
      now: fiveDaysLater,
      disableIfFailingSince: new Date(fiveDaysLater.getTime() - 5 * day),
    });
    expect((await endpoints.find('whe_1'))?.toState()).toMatchObject({
      enabled: false,
      disabledReason: 'FAILING',
      failingSince: now,
    });
    const { rows: attempts } = await pool.query(
      'select http_status, error, duration_ms from webhook_delivery_attempts order by attempted_at',
    );
    expect(attempts).toEqual([
      { http_status: 500, error: null, duration_ms: 30 },
      { http_status: 500, error: null, duration_ms: 30 },
    ]);

    // Retention: the event goes with its deliveries and attempts.
    await store.purge(new Date(now.getTime() + 30 * day));
    const { rows: left } = await pool.query(
      'select (select count(*) from webhook_events)::int as events, (select count(*) from webhook_deliveries)::int as deliveries, (select count(*) from webhook_delivery_attempts)::int as attempts',
    );
    expect(left).toEqual([{ events: 0, deliveries: 0, attempts: 0 }]);
  });
});

describe('PostgresWebhookDeliveryLog', () => {
  const { pool, db } = createDatabaseConnection(
    { url: testDatabaseUrl(), poolMax: 3 },
    {
      // Repositories called outside any application, as fixtures are (#324).
      outsideAnyApplication: DEFAULT_APPLICATION_ID,
    },
  );
  const endpoints = new PostgresWebhookEndpointRepository(db);
  const store = new PostgresWebhookDeliveryStore(db);
  const outbox = new PostgresWebhookOutbox();
  const log = new PostgresWebhookDeliveryLog(db);

  beforeEach(() => truncateAllTables(pool));
  afterAll(() => pool.end());

  it('pages deliveries newest first with their latest attempt, and resends once', async () => {
    await endpoints.save(endpointAt('whe_1', now));
    await endpoints.save(endpointAt('whe_2', now));
    const first = await outbox.record(db, {
      type: 'purchase.completed',
      data: { purchaseId: 'pur_1' },
      occurredAt: now,
    });
    await outbox.record(db, { type: 'subscription.started', data: {}, occurredAt: later });
    await store.dispatch(10, fanOutAll);

    const delivery = (await store.load(`whd_${first}_whe_1`))!.delivery;
    for (const [index, httpStatus] of [500, 200].entries()) {
      const attemptedAt = new Date(now.getTime() + index * 60_000);
      const outcome = { httpStatus, error: null, durationMs: 30 };
      delivery.record(outcome, attemptedAt);
      // oxlint-disable-next-line no-await-in-loop
      await store.record({
        delivery,
        endpointId: 'whe_1',
        attempt: { id: `wha_${index}`, deliveryId: delivery.id, attemptedAt, ...outcome },
        succeeded: httpStatus === 200,
        now: attemptedAt,
        disableIfFailingSince: new Date(0),
      });
    }

    const page = await log.list({ endpointId: 'whe_1', limit: 1 });
    expect(page.items).toMatchObject([
      {
        eventType: 'subscription.started',
        occurredAt: later,
        delivery: { endpointId: 'whe_1', status: 'PENDING', attempts: 0 },
        lastAttempt: null,
      },
    ]);
    const next = await log.list({ endpointId: 'whe_1', limit: 1, before: page.next! });
    expect(next).toMatchObject({
      items: [
        {
          eventType: 'purchase.completed',
          delivery: { id: delivery.id, status: 'SUCCEEDED', attempts: 2 },
          lastAttempt: { httpStatus: 200, error: null },
        },
      ],
      next: null,
    });
    await expect(
      log.list({ endpointId: 'whe_1', status: 'SUCCEEDED', limit: 10 }),
    ).resolves.toMatchObject({ items: [{ delivery: { id: delivery.id } }] });
    expect((await log.list({ endpointId: 'whe_2', limit: 10 })).items).toHaveLength(2);

    const detail = await log.find(delivery.id);
    expect(detail?.event).toEqual({
      id: first,
      type: 'purchase.completed',
      data: { purchaseId: 'pur_1' },
      occurredAt: now,
    });
    expect(detail?.attempts.map((attempt) => attempt.httpStatus)).toEqual([500, 200]);
    await expect(log.find('whd_unknown')).resolves.toBeNull();

    // Two resends at once: one wins.
    delivery.resend(later);
    await expect(log.resend(delivery, 'SUCCEEDED')).resolves.toBe(true);
    await expect(log.resend(delivery, 'SUCCEEDED')).resolves.toBe(false);
    expect((await log.find(delivery.id))?.delivery).toMatchObject({
      status: 'PENDING',
      attempts: 0,
      nextAttemptAt: later,
    });
    await expect(store.claimDue(later, new Date(later.getTime() + 1), 10)).resolves.toContain(
      delivery.id,
    );

    // Every failed delivery of a period, to one endpoint.
    await pool.query(`update webhook_deliveries set status = 'FAILED'`);
    const period = { from: now, to: new Date(now.getTime() + 1) };
    await expect(log.resendFailed('whe_2', period, later)).resolves.toBe(2);
    await expect(log.resendFailed('whe_2', period, later)).resolves.toBe(0);
    const { rows: statuses } = await pool.query(
      'select endpoint_id, status, attempts from webhook_deliveries order by endpoint_id, id',
    );
    expect(statuses).toEqual([
      { endpoint_id: 'whe_1', status: 'FAILED', attempts: 0 },
      { endpoint_id: 'whe_1', status: 'FAILED', attempts: 0 },
      { endpoint_id: 'whe_2', status: 'PENDING', attempts: 0 },
      { endpoint_id: 'whe_2', status: 'PENDING', attempts: 0 },
    ]);
  });
});

const at = (offset: number) => new Date(now.getTime() + offset * 1000);

describe('PostgresWebhookEventFeed', () => {
  const { pool, db } = createDatabaseConnection(
    { url: testDatabaseUrl(), poolMax: 2 },
    {
      // Repositories called outside any application, as fixtures are (#324).
      outsideAnyApplication: DEFAULT_APPLICATION_ID,
    },
  );
  const outbox = new PostgresWebhookOutbox();
  const feed = new PostgresWebhookEventFeed(db);

  beforeEach(() => truncateAllTables(pool));
  afterAll(() => pool.end());

  it('feeds another reader the events after a cursor, in order, without marking them (#544)', async () => {
    const first = await outbox.record(db, {
      type: 'purchase.completed',
      data: {},
      occurredAt: at(1),
    });
    await outbox.record(db, { type: 'member.joined', data: {}, occurredAt: at(2) });
    const third = await outbox.record(db, {
      type: 'subscription.canceled',
      data: { organizationId: 'org_a' },
      occurredAt: at(3),
    });
    await outbox.record(db, { type: 'purchase.refunded', data: {}, occurredAt: at(10) });
    const types = ['purchase.completed', 'subscription.canceled', 'purchase.refunded'];
    const read = await feed.after({
      cursor: { occurredAt: at(0), eventId: '' },
      types,
      until: at(5),
      limit: 10,
    });
    expect(read.map((event) => event.id)).toEqual([first, third]);
    expect(read[1]).toEqual({
      id: third,
      type: 'subscription.canceled',
      data: { organizationId: 'org_a' },
      occurredAt: at(3),
    });
    await expect(
      feed.after({ cursor: { occurredAt: at(1), eventId: first }, types, until: at(5), limit: 10 }),
    ).resolves.toHaveLength(1);
    await expect(
      feed.after({ cursor: { occurredAt: at(0), eventId: '' }, types, until: at(5), limit: 1 }),
    ).resolves.toHaveLength(1);
    await expect(
      feed.after({
        cursor: { occurredAt: at(0), eventId: '' },
        types: [],
        until: at(5),
        limit: 10,
      }),
    ).resolves.toEqual([]);
    // Still waiting for the endpoints' dispatch.
    const { rows } = await pool.query(
      'select count(*)::int as n from webhook_events where dispatched_at is null',
    );
    expect(rows[0].n).toBe(4);
  });
});
