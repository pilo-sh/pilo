import { generateId } from '@pilo-platform/ids';
import type { JobQueue } from '@pilo-platform/jobs';
import { WEBHOOK_EVENT_ID_PREFIX } from '../domain/billing.constants.js';
import { UnknownProviderError } from '../domain/errors.js';
import { WebhookEvent } from '../domain/webhook-event.js';
import { PROCESS_WEBHOOK_EVENT_JOB } from './billing.constants.js';
import type { ProviderAccess } from './provider-access.js';
import type {
  BillingProvidersRegistry,
  Clock,
  ReceiveWebhookInput,
  WebhookEventRepository,
} from './billing.types.js';

// The inbox (ADR-009 § 6): the signature is verified with the active configuration's secret,
// each provider event is stored once, then processed by the worker. Acknowledged quickly so
// the provider does not retry for nothing.
export class ReceiveWebhook {
  constructor(
    private readonly deps: {
      access: ProviderAccess;
      registry: BillingProvidersRegistry;
      events: WebhookEventRepository;
      queue: JobQueue;
      clock?: Clock;
    },
  ) {}

  async execute(input: ReceiveWebhookInput): Promise<{ duplicate: boolean }> {
    const { access, registry, events, queue } = this.deps;
    if (!registry.supports(input.provider)) {
      throw new UnknownProviderError(input.provider);
    }
    const { configuration, provider } = await access.active();
    if (configuration.provider !== input.provider) {
      throw new UnknownProviderError(input.provider);
    }
    const providerEvent = provider.verifyWebhook(input.rawBody, input.headers);
    const event = WebhookEvent.receive({
      id: generateId(WEBHOOK_EVENT_ID_PREFIX),
      providerConfigurationId: configuration.id,
      externalEventId: providerEvent.id,
      type: providerEvent.type,
      externalObjectId: providerEvent.externalObjectId,
      now: this.deps.clock?.() ?? new Date(),
    });
    if ((await events.insert(event)) === 'duplicate') {
      return { duplicate: true };
    }
    await queue.enqueue(PROCESS_WEBHOOK_EVENT_JOB, { webhookEventId: event.id });
    return { duplicate: false };
  }
}
