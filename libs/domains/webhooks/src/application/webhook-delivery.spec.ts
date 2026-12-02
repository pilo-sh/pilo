import { describe, expect, it } from 'vitest';
import { WebhookEndpoint } from '../domain/webhook-endpoint.js';
import type { WebhookAttemptOutcome, WebhookEndpointState } from '../domain/webhooks.types.js';
import { DeliverWebhook } from './deliver-webhook.js';
import { RunWebhookTick } from './run-webhook-tick.js';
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
  return { endpoints, store, queue, settings, transport, tick, deliver, runAt };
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
