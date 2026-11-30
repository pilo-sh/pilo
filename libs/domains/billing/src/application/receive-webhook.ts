import type { SecretCipher } from '@pilo-platform/encryption';
import { generateId } from '@pilo-platform/ids';
import type { JobQueue } from '@pilo-platform/jobs';
import { WEBHOOK_EVENT_ID_PREFIX } from '../domain/billing.constants.js';
import { ConfigurationNotFoundError, UnknownProviderError } from '../domain/errors.js';
import { WebhookEvent } from '../domain/webhook-event.js';
import { PROCESS_WEBHOOK_EVENT_JOB } from './billing.constants.js';
import { providerFor } from './provider-for.js';
import type {
  BillingProvidersRegistry,
  Clock,
  ProviderConfigurationRepository,
  ReceiveWebhookInput,
  WebhookEventRepository,
} from './billing.types.js';

// The inbox (ADR-009 § 6). The URL names the configuration, active or not: an account the SaaS
// moved away from still sends renewals, failures, refunds and retries for its customers. The
// signature is verified with that configuration's secret, each provider event is stored once
// per configuration, then processed by the worker. Acknowledged quickly so the provider does
// not retry for nothing. No payload is kept: processing re-reads the provider's state.
export class ReceiveWebhook {
  constructor(
    private readonly deps: {
      configurations: ProviderConfigurationRepository;
      registry: BillingProvidersRegistry;
      cipher: SecretCipher;
      events: WebhookEventRepository;
      queue: JobQueue;
      clock?: Clock;
    },
  ) {}

  async execute(input: ReceiveWebhookInput): Promise<{ duplicate: boolean }> {
    const { configurations, registry, cipher, events, queue } = this.deps;
    if (!registry.supports(input.provider)) {
      throw new UnknownProviderError(input.provider);
    }
    const configuration = await configurations.findByKey(input.configurationKey);
    // A retired configuration has no obligation left: its address answers like an unknown one.
    if (configuration?.provider !== input.provider || configuration.status === 'RETIRED') {
      throw new ConfigurationNotFoundError();
    }
    const provider = providerFor(registry, cipher, configuration);
    const providerEvent = await provider.verifyWebhook(input.rawBody, input.headers);
    const event = WebhookEvent.receive({
      id: generateId(WEBHOOK_EVENT_ID_PREFIX),
      providerConfigurationId: configuration.id,
      externalEventId: providerEvent.id,
      type: providerEvent.type,
      kind: providerEvent.kind,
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
