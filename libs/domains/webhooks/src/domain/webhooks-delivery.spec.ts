import { describe, expect, it } from 'vitest';
import { WebhookDeliveryPendingError, WebhooksInvalidError } from './errors.js';
import { signedHeaders } from './signature.js';
import { WebhookDelivery } from './webhook-delivery.js';
import { WebhookEndpoint } from './webhook-endpoint.js';
import { createWebhookEvent, webhookPayload } from './webhook-event.js';
import { WEBHOOK_EVENT_TYPES, WEBHOOK_RETRY_DELAYS_SECONDS } from './webhooks.constants.js';

const now = new Date('2026-12-02T10:00:00Z');
const answered = (httpStatus: number) => ({ httpStatus, error: null, durationMs: 12 });
const timeout = { httpStatus: null, error: 'TIMEOUT' as const, durationMs: 10_000 };

function delivery() {
  return WebhookDelivery.create({ id: 'whd_1', eventId: 'evt_1', endpointId: 'whe_1', now });
}

describe('WebhookDelivery', () => {
  it('is resent once done, from its first attempt, never while pending', () => {
    const subject = delivery();
    expect(() => subject.resend(now)).toThrow(WebhookDeliveryPendingError);
    subject.record(answered(200), now);
    const later = new Date(now.getTime() + 1000);
    subject.resend(later);
    expect(subject.toState()).toMatchObject({
      status: 'PENDING',
      attempts: 0,
      nextAttemptAt: later,
      lastAttemptAt: now,
    });
  });

  it('succeeds on any 2xx answer', () => {
    const subject = delivery();
    expect(subject.record(answered(204), now)).toBe(true);
    expect(subject.toState()).toMatchObject({
      status: 'SUCCEEDED',
      attempts: 1,
      lastAttemptAt: now,
    });
  });

  it('tries again after each delay, then fails: redirects and errors are failures', () => {
    const subject = delivery();
    let at = now;
    for (const [index, delay] of WEBHOOK_RETRY_DELAYS_SECONDS.entries()) {
      const outcome = [answered(500), answered(302), timeout][index % 3]!;
      expect(subject.record(outcome, at)).toBe(false);
      expect(subject.toState()).toMatchObject({
        status: 'PENDING',
        attempts: index + 1,
        nextAttemptAt: new Date(at.getTime() + delay * 1000),
      });
      at = subject.toState().nextAttemptAt;
    }
    subject.record(answered(503), at);
    expect(subject.toState()).toMatchObject({
      status: 'FAILED',
      attempts: WEBHOOK_RETRY_DELAYS_SECONDS.length + 1,
    });
    // About three days in all (ADR-018 § 3).
    const days = (at.getTime() - now.getTime()) / 86_400_000;
    expect(days).toBeGreaterThan(2.5);
    expect(days).toBeLessThan(3.5);
  });

  it('stops when its endpoint was turned off', () => {
    const subject = delivery();
    subject.abandon(now);
    expect(subject.isPending).toBe(false);
    expect(subject.toState().attempts).toBe(0);
  });
});

describe('signedHeaders (Standard Webhooks)', () => {
  // A readable test secret: 32 ASCII bytes, base64-encoded. The implementation was also checked
  // against the specification's published test vector.
  const secret = `whsec_${Buffer.from('platform-test-signing-secret-32b').toString('base64')}`;

  it('signs id.timestamp.body with HMAC-SHA256 of the decoded secret', () => {
    expect(
      signedHeaders({
        secret,
        eventId: 'evt_test',
        sentAt: new Date(1_764_669_600_000),
        body: '{"type":"purchase.completed"}',
      }),
    ).toEqual({
      'webhook-id': 'evt_test',
      'webhook-timestamp': '1764669600',
      'webhook-signature': 'v1,MG1AQskf4FTcpWj9T2rgc8H2dQOoV0DeUzvmWox/L1E=',
    });
  });
});

describe('events', () => {
  it('knows only the catalog types, and sends type, timestamp and data', () => {
    expect(() =>
      createWebhookEvent({ id: 'evt_1', type: 'user.created', data: {}, occurredAt: now }),
    ).toThrow(WebhooksInvalidError);
    const event = createWebhookEvent({
      id: 'evt_1',
      type: 'purchase.completed',
      data: { purchaseId: 'pur_1' },
      occurredAt: now,
    });
    expect(JSON.parse(webhookPayload(event))).toEqual({
      type: 'purchase.completed',
      timestamp: '2026-12-02T10:00:00.000Z',
      data: { purchaseId: 'pur_1' },
    });
  });

  it('reaches only enabled endpoints that ticked the type', () => {
    const endpoint = WebhookEndpoint.create({
      id: 'whe_1',
      url: 'https://api.example.com/events',
      eventTypes: ['purchase.completed'],
      encryptedSecret: 'enc',
      now,
    });
    expect(endpoint.receives('purchase.completed')).toBe(true);
    expect(endpoint.receives('purchase.refunded')).toBe(false);
    endpoint.change({ enabled: false }, now);
    expect(endpoint.receives('purchase.completed')).toBe(false);
  });

  it('sends member and organization events only once an admin ticks them (#388)', () => {
    const added = [
      'member.joined',
      'member.role_changed',
      'member.removed',
      'organization.deleted',
    ] as const;
    expect(WEBHOOK_EVENT_TYPES).toEqual(expect.arrayContaining([...added]));
    // An endpoint registered with every type that existed before them: no wildcard.
    const endpoint = WebhookEndpoint.create({
      id: 'whe_1',
      url: 'https://api.example.com/events',
      eventTypes: WEBHOOK_EVENT_TYPES.filter(
        (type) => !(added as readonly string[]).includes(type),
      ),
      encryptedSecret: 'enc',
      now,
    });
    expect(added.filter((type) => endpoint.receives(type))).toEqual([]);
    endpoint.change({ eventTypes: ['member.removed', 'purchase.completed'] }, now);
    expect(added.filter((type) => endpoint.receives(type))).toEqual(['member.removed']);
    expect(
      JSON.parse(
        webhookPayload(
          createWebhookEvent({
            id: 'evt_1',
            type: 'member.removed',
            data: { organizationId: 'org_1', accountId: 'usr_1' },
            occurredAt: now,
          }),
        ),
      ),
    ).toEqual({
      type: 'member.removed',
      timestamp: '2026-12-02T10:00:00.000Z',
      data: { organizationId: 'org_1', accountId: 'usr_1' },
    });
  });
});
