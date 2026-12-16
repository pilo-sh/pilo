import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import type { Backends, StubWebhookEvent } from '@/testing/backends.types';
import { openConsole } from '@/testing/console';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function event(id: string, status: StubWebhookEvent['status']): StubWebhookEvent {
  return {
    id,
    externalEventId: `evt_${id}`,
    type: 'customer.subscription.updated',
    status,
    attempts: status === 'FAILED' ? 3 : 1,
    lastError: status === 'FAILED' ? 'PRICE_NOT_MAPPED' : null,
    receivedAt: '2026-12-15T10:00:00.000Z',
    processedAt: null,
  };
}

function inbox(events: StubWebhookEvent[]): Backends {
  const backends = createBackends({ platformUrl: null, instanceSession: 'owner@example.test' });
  backends.billing = {
    products: [],
    mappings: [],
    taxHandling: 'none',
    priceTaxBehavior: null,
    providerTax: 'READY',
    missing: [],
    defaultTaxCode: null,
    taxCodes: {},
    publishFailures: {},
    providerProducts: [],
    importFailures: {},
    webhookEvents: events,
  };
  return backends;
}

const retryRoute = 'POST /v1/admin/billing/webhook-events/one/retry';

describe('retrying a failed webhook event (#469)', () => {
  it('offers it on failed events only', async () => {
    await openConsole(
      '/default/payments/webhooks',
      inbox([event('one', 'FAILED'), event('two', 'PROCESSED')]),
    );
    expect(await screen.findByRole('button', { name: 'Retry evt_one' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Retry evt_two' })).toBeNull();
  });

  it('says it was retried, then reads the inbox again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const backends = inbox([event('one', 'FAILED')]);
    const view = await openConsole('/default/payments/webhooks', backends);
    await view.user.click(await screen.findByRole('button', { name: 'Retry evt_one' }));
    expect(await screen.findByText('Retried')).toBeTruthy();
    expect(backends.callsTo(retryRoute)).toHaveLength(1);

    const reads = backends.callsTo('GET /v1/admin/billing/webhook-events').length;
    const handled = backends.billing?.webhookEvents?.[0];
    if (handled) handled.status = 'PROCESSED';
    await vi.advanceTimersByTimeAsync(3_000);
    await waitFor(() =>
      expect(backends.callsTo('GET /v1/admin/billing/webhook-events').length).toBeGreaterThan(
        reads,
      ),
    );
    await waitFor(() => expect(screen.queryByText('Retried')).toBeNull());
    expect(screen.queryByRole('button', { name: 'Retry evt_one' })).toBeNull();
  });

  it('words a refusal when the event no longer failed', async () => {
    const backends = inbox([event('one', 'FAILED')]);
    backends.fail(retryRoute, {
      status: 409,
      body: { code: 'WEBHOOK_EVENT_NOT_FAILED', message: '' },
    });
    const view = await openConsole('/default/payments/webhooks', backends);
    await view.user.click(await screen.findByRole('button', { name: 'Retry evt_one' }));
    expect(
      await screen.findByText(
        'This event has not failed, or is no longer failing: only a failed event can be retried.',
      ),
    ).toBeTruthy();
  });
});
