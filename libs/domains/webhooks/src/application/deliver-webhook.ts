import type { SecretCipher } from '@pilo/encryption';
import { generateId } from '@pilo/ids';
import { signedHeaders } from '../domain/signature.js';
import { webhookPayload } from '../domain/webhook-event.js';
import {
  WEBHOOK_ATTEMPT_ID_PREFIX,
  WEBHOOK_FAILING_DISABLE_AFTER_MS,
} from '../domain/webhooks.constants.js';
import type {
  Clock,
  DeliverWebhookJob,
  WebhookDeliveryStore,
  WebhookSettingsRepository,
  WebhookTransport,
} from './webhooks.types.js';

// One attempt of one delivery (ADR-018 § 3): signed with the endpoint's secret, logged without
// the response body. A failure schedules the next attempt; an endpoint failing for 5 days in
// a row is disabled. Nothing in Platform depends on the answer.
export class DeliverWebhook {
  constructor(
    private readonly deps: {
      deliveries: WebhookDeliveryStore;
      settings: WebhookSettingsRepository;
      cipher: SecretCipher;
      transport: WebhookTransport;
      clock?: Clock;
    },
  ) {}

  async execute(job: DeliverWebhookJob): Promise<void> {
    const { deliveries, settings, cipher, transport } = this.deps;
    const loaded = await deliveries.load(job.deliveryId);
    // Done, or claimed again by a later tick: this job is stale.
    if (
      !loaded?.delivery.isPending ||
      loaded.delivery.toState().nextAttemptAt.getTime() !== Date.parse(job.claimedUntil)
    ) {
      return;
    }
    const { delivery, event, endpoint } = loaded;
    const clock = this.deps.clock ?? (() => new Date());
    const base = { delivery, endpointId: endpoint.id };

    if (!endpoint.isEnabled) {
      const now = clock();
      delivery.abandon(now);
      await deliveries.record({
        ...base,
        attempt: null,
        succeeded: null,
        now,
        disableIfFailingSince: now,
      });
      return;
    }

    const body = webhookPayload(event);
    const started = clock();
    const outcome = await transport.send({
      url: endpoint.url,
      headers: signedHeaders({
        secret: cipher.decrypt(endpoint.encryptedSecret),
        eventId: event.id,
        sentAt: started,
        body,
      }),
      body,
      allowPrivateAddresses: (await settings.get()).allowPrivateAddresses,
    });
    const now = clock();
    const succeeded = delivery.record(outcome, now);
    await deliveries.record({
      ...base,
      attempt: {
        id: generateId(WEBHOOK_ATTEMPT_ID_PREFIX, now.getTime()),
        deliveryId: delivery.id,
        attemptedAt: started,
        ...outcome,
      },
      succeeded,
      now,
      disableIfFailingSince: new Date(now.getTime() - WEBHOOK_FAILING_DISABLE_AFTER_MS),
    });
  }
}
