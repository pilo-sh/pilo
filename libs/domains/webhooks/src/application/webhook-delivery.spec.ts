import { describe, expect, it } from 'vitest';
import { WebhookEndpoint } from '../domain/webhook-endpoint.js';
import type { WebhookAttemptOutcome, WebhookEndpointState } from '../domain/webhooks.types.js';
import {
  WebhookDeliveryNotFoundError,
  WebhookDeliveryPendingError,
  WebhookEndpointDisabledError,
  WebhookEndpointNotFoundError,
  WebhooksInvalidError,
} from '../domain/errors.js';
import { DeliverWebhook } from './deliver-webhook.js';
import { RunWebhookTick } from './run-webhook-tick.js';
import { WebhookDeliveryLog } from './webhook-delivery-log.js';
import {
  InMemoryWebhookDeliveries,
  InMemoryWebhookEndpoints,
  InMemoryWebhookSettings,
  RecordingQueue,
  ReversibleCipher,
  ScriptedTransport,
} from './testing.js';
import { DELIVER_WEBHOOK_JOB, WEBHOOK_CLAIM_MS } from './webhooks.constants.js';
import type { DeliverWebhookJob } from './webhooks.types.js';

const start = new Date('2026-12-02T10:00:00Z');
const DAY = 86_400_000;
const ok: WebhookAttemptOutcome = { httpStatus: 200, error: null, durationMs: 40 };
const down: WebhookAttemptOutcome = { httpStatus: 503, error: null, durationMs: 40 };

function endpoint(id: string, eventTypes: string[], enabled = true): WebhookEndpointState {
  const created = WebhookEndpoint.create({
    id,
    url: `https://${id}.example.com/events`,
    eventTypes,
    encryptedSecret: new ReversibleCipher().encrypt(`whsec_${Buffer.from(id).toString('base64')}`),
    now: start,
  });
  if (!enabled) {
    created.change({ enabled: false }, start);
  }
  return created.toState();
}

function setup(outcomes: WebhookAttemptOutcome[]) {
  const endpoints = new InMemoryWebhookEndpoints();
  for (const row of [
    endpoint('whe_a', ['purchase.completed']),
    endpoint('whe_b', ['subscription.started']),
    endpoint('whe_c', ['purchase.completed'], false),
  ]) {
    endpoints.rows.set(row.id, row);
  }
  const store = new InMemoryWebhookDeliveries(endpoints.rows);
  store.addEvent({
    id: 'evt_1',
    type: 'purchase.completed',
    data: { purchaseId: 'pur_1' },
    occurredAt: start,
  });
  const queue = new RecordingQueue();
  const settings = new InMemoryWebhookSettings();
  const transport = new ScriptedTransport(outcomes);
  let now = start;
  const clock = () => now;
  const tick = new RunWebhookTick(store, queue, clock);
  const deliver = new DeliverWebhook({
    deliveries: store,
    settings,
    cipher: new ReversibleCipher(),
    transport,
    clock,
  });
  // Runs a tick at `at`, then the jobs it enqueued.
  const runAt = async (at: Date) => {
    now = at;
    const before = queue.jobs.length;
    await tick.execute();
    for (const job of queue.jobs.slice(before)) {
      // oxlint-disable-next-line no-await-in-loop
      await deliver.execute(job.data as DeliverWebhookJob);
    }
  };
  const log = new WebhookDeliveryLog(store, endpoints, clock);
  return { endpoints, store, queue, settings, transport, tick, deliver, runAt, log };
}

describe('webhook delivery', () => {
  it('fans an event out to the enabled endpoints that ticked its type, and signs it', async () => {
    const { store, queue, transport, runAt, endpoints } = setup([ok]);
    await runAt(start);

    expect([...store.deliveries.values()].map((row) => row.endpointId)).toEqual(['whe_a']);
    expect(queue.jobs).toEqual([
      {
        name: DELIVER_WEBHOOK_JOB.name,
        data: {
          deliveryId: expect.stringMatching(/^whd_/),
          claimedUntil: new Date(start.getTime() + WEBHOOK_CLAIM_MS).toISOString(),
        },
        options: undefined,
      },
    ]);
    expect(transport.requests).toHaveLength(1);
    const [request] = transport.requests;
    expect(request).toMatchObject({
      url: 'https://whe_a.example.com/events',
      allowPrivateAddresses: false,
      headers: { 'webhook-id': 'evt_1', 'webhook-timestamp': String(start.getTime() / 1000) },
    });
    expect(request?.headers['webhook-signature']).toMatch(/^v1,[A-Za-z0-9+/]{43}=$/);
    expect(JSON.parse(request?.body ?? '')).toMatchObject({ type: 'purchase.completed' });
    expect([...store.deliveries.values()][0]).toMatchObject({ status: 'SUCCEEDED', attempts: 1 });
    expect(store.attempts).toMatchObject([{ httpStatus: 200, error: null, durationMs: 40 }]);
    expect(endpoints.rows.get('whe_a')?.failingSince).toBeNull();

    // Nothing left: a later tick sends nothing again.
    await runAt(new Date(start.getTime() + DAY));
    expect(transport.requests).toHaveLength(1);
  });

  it('retries a failing endpoint, and disables it after 5 days of failures', async () => {
    const { store, transport, runAt, endpoints, settings } = setup([down]);
    settings.state = { allowPrivateAddresses: true, updatedAt: start };
    await runAt(start);
    const [delivery] = [...store.deliveries.values()];
    expect(delivery).toMatchObject({ status: 'PENDING', attempts: 1 });
    expect(delivery?.nextAttemptAt).toEqual(new Date(start.getTime() + 60_000));
    expect(endpoints.rows.get('whe_a')?.failingSince).toEqual(start);
    expect(transport.requests[0]?.allowPrivateAddresses).toBe(true);

    // Not due yet: no attempt.
    await runAt(new Date(start.getTime() + 30_000));
    expect(transport.requests).toHaveLength(1);

    store.addEvent({
      id: 'evt_2',
      type: 'purchase.completed',
      data: {},
      occurredAt: new Date(start.getTime() + 5 * DAY),
    });
    await runAt(new Date(start.getTime() + 5 * DAY + 1));
    expect(endpoints.rows.get('whe_a')).toMatchObject({
      enabled: false,
      disabledReason: 'FAILING',
    });

    // Turned off: what is still pending stops without a request.
    const sent = transport.requests.length;
    await runAt(new Date(start.getTime() + 6 * DAY));
    expect(transport.requests).toHaveLength(sent);
    expect([...store.deliveries.values()].every((row) => row.status !== 'PENDING')).toBe(true);
  });

  it('ignores a job whose claim was replaced', async () => {
    const { store, queue, transport, tick, deliver } = setup([ok]);
    await tick.execute();
    const [job] = queue.jobs;
    const data = job?.data as DeliverWebhookJob;
    const row = store.deliveries.get(data.deliveryId)!;
    row.nextAttemptAt = new Date(row.nextAttemptAt.getTime() + 1);
    await deliver.execute(data);
    expect(transport.requests).toHaveLength(0);
  });

  it('purges events older than 30 days', async () => {
    const { store, runAt } = setup([ok]);
    await runAt(new Date(start.getTime() + 31 * DAY));
    expect(store.events.size).toBe(0);
  });
});

describe('webhook delivery log', () => {
  it('shows a delivery with its body and attempts, and resends it once done', async () => {
    const { log, runAt, transport } = setup([down, down, ok]);
    await runAt(start);
    const page = await log.list('whe_a', {});
    expect(page.next).toBeNull();
    expect(page.items).toMatchObject([
      {
        eventType: 'purchase.completed',
        occurredAt: start,
        delivery: { status: 'PENDING', attempts: 1 },
        lastAttempt: { httpStatus: 503, error: null },
      },
    ]);
    const id = page.items[0]!.delivery.id;

    // Still being tried: no resend.
    await expect(log.resend(id)).rejects.toBeInstanceOf(WebhookDeliveryPendingError);

    await runAt(new Date(start.getTime() + 60_000));
    await runAt(new Date(start.getTime() + 360_000));
    const done = await log.get(id);
    expect(done.delivery).toMatchObject({ status: 'SUCCEEDED', attempts: 3 });
    expect(done.event).toEqual({
      id: 'evt_1',
      type: 'purchase.completed',
      data: { purchaseId: 'pur_1' },
      occurredAt: start,
    });
    expect(done.attempts.map((attempt) => attempt.httpStatus)).toEqual([503, 503, 200]);

    const resentAt = new Date(start.getTime() + DAY);
    await runAt(resentAt);
    const resent = await log.resend(id);
    expect(resent.delivery).toMatchObject({
      status: 'PENDING',
      attempts: 0,
      nextAttemptAt: resentAt,
    });
    await runAt(resentAt);
    expect(transport.requests).toHaveLength(4);
    expect(transport.requests[3]?.headers['webhook-id']).toBe('evt_1');
    const after = await log.get(id);
    expect(after.delivery).toMatchObject({ status: 'SUCCEEDED', attempts: 1 });
    expect(after.attempts).toHaveLength(4);
  });

  it('refuses a resend to a turned-off endpoint, and unknown ids', async () => {
    const { log, runAt, endpoints } = setup([ok]);
    await runAt(start);
    const [item] = (await log.list('whe_a', {})).items;
    const turnedOff = WebhookEndpoint.restore(endpoints.rows.get('whe_a')!);
    turnedOff.change({ enabled: false }, start);
    await endpoints.save(turnedOff);

    await expect(log.resend(item!.delivery.id)).rejects.toBeInstanceOf(
      WebhookEndpointDisabledError,
    );
    await expect(log.get('whd_unknown')).rejects.toBeInstanceOf(WebhookDeliveryNotFoundError);
    await expect(log.resend('whd_unknown')).rejects.toBeInstanceOf(WebhookDeliveryNotFoundError);
    await expect(log.list('whe_unknown', {})).rejects.toBeInstanceOf(WebhookEndpointNotFoundError);
  });

  it('resends the failed deliveries of a period to an endpoint that is on', async () => {
    const { log, runAt, store, endpoints } = setup([down]);
    await runAt(start);
    const [row] = [...store.deliveries.values()];
    Object.assign(row!, { status: 'FAILED' });
    const period = { from: start, to: new Date(start.getTime() + 1) };

    await expect(
      log.resendFailed('whe_a', { from: period.to, to: period.from }),
    ).rejects.toBeInstanceOf(WebhooksInvalidError);
    await expect(
      log.resendFailed('whe_a', { from: period.to, to: new Date(start.getTime() + DAY) }),
    ).resolves.toBe(0);
    const resentAt = new Date(start.getTime() + DAY);
    await runAt(resentAt);
    await expect(log.resendFailed('whe_a', period)).resolves.toBe(1);
    expect(row).toMatchObject({ status: 'PENDING', attempts: 0, nextAttemptAt: resentAt });
    await expect(log.resendFailed('whe_a', period)).resolves.toBe(0);

    const turnedOff = WebhookEndpoint.restore(endpoints.rows.get('whe_a')!);
    turnedOff.change({ enabled: false }, start);
    await endpoints.save(turnedOff);
    await expect(log.resendFailed('whe_a', period)).rejects.toBeInstanceOf(
      WebhookEndpointDisabledError,
    );
    await expect(log.resendFailed('whe_unknown', period)).rejects.toBeInstanceOf(
      WebhookEndpointNotFoundError,
    );
  });

  it("pages an endpoint's deliveries newest first, and filters them by status", async () => {
    const { log, runAt, store } = setup([ok]);
    for (const [index, at] of [1, 2].entries()) {
      store.addEvent({
        id: `evt_${index + 2}`,
        type: 'purchase.completed',
        data: {},
        occurredAt: new Date(start.getTime() + at * 1000),
      });
    }
    await runAt(start);
    await runAt(new Date(start.getTime() + 1000));

    const first = await log.list('whe_a', { limit: 2 });
    expect(first.items).toHaveLength(2);
    expect(first.next).toBe(first.items[1]!.delivery.id);
    const second = await log.list('whe_a', { limit: 2, before: first.next! });
    expect(second.items).toHaveLength(1);
    expect(second.next).toBeNull();
    const ids = [...first.items, ...second.items].map((item) => item.delivery.id);
    expect(ids).toEqual(ids.toSorted().toReversed());

    expect((await log.list('whe_a', { status: 'FAILED' })).items).toEqual([]);
    expect((await log.list('whe_a', { status: 'SUCCEEDED' })).items).toHaveLength(3);
  });
});
