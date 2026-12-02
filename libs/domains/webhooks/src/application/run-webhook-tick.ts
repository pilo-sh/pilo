import { generateId } from '@pilo/ids';
import type { JobQueue } from '@pilo/jobs';
import { WebhookDelivery } from '../domain/webhook-delivery.js';
import type { WebhookEndpoint } from '../domain/webhook-endpoint.js';
import { WEBHOOK_DELIVERY_ID_PREFIX, WEBHOOK_RETENTION_MS } from '../domain/webhooks.constants.js';
import type { WebhookEventState } from '../domain/webhooks.types.js';
import {
  DELIVER_WEBHOOK_JOB,
  WEBHOOK_CLAIM_BATCH,
  WEBHOOK_CLAIM_MS,
  WEBHOOK_DISPATCH_BATCH,
} from './webhooks.constants.js';
import type { Clock, WebhookDispatchStore } from './webhooks.types.js';

// What the worker does every few seconds (ADR-018 § 3). Safe to run on several workers at
// once: events and deliveries are locked and claimed in the database.
export class RunWebhookTick {
  constructor(
    private readonly store: WebhookDispatchStore,
    private readonly queue: JobQueue,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(): Promise<void> {
    const now = this.clock();
    await this.dispatch(now);
    await this.deliverDue(now);
    await this.store.purge(new Date(now.getTime() - WEBHOOK_RETENTION_MS));
  }

  // The outbox, fanned out to the enabled endpoints subscribed to each event's type.
  private async dispatch(now: Date): Promise<void> {
    const fanOut = (event: WebhookEventState, endpoints: WebhookEndpoint[]) =>
      endpoints
        .filter((endpoint) => endpoint.receives(event.type))
        .map((endpoint) =>
          WebhookDelivery.create({
            id: generateId(WEBHOOK_DELIVERY_ID_PREFIX, now.getTime()),
            eventId: event.id,
            endpointId: endpoint.id,
            now,
          }),
        );
    // A full batch may leave more: the next one takes the events this one left.
    if ((await this.store.dispatch(WEBHOOK_DISPATCH_BATCH, fanOut)) === WEBHOOK_DISPATCH_BATCH) {
      await this.dispatch(now);
    }
  }

  // One job per due delivery, each holding its claim.
  private async deliverDue(now: Date): Promise<void> {
    const until = new Date(now.getTime() + WEBHOOK_CLAIM_MS);
    const claimed = await this.store.claimDue(now, until, WEBHOOK_CLAIM_BATCH);
    await Promise.all(
      claimed.map((deliveryId) =>
        this.queue.enqueue(DELIVER_WEBHOOK_JOB, {
          deliveryId,
          claimedUntil: until.toISOString(),
        }),
      ),
    );
  }
}
