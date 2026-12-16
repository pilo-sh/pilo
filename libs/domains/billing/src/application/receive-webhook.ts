import type { SecretCipher } from '@pilo/encryption';
import { generateId } from '@pilo/ids';
import type { JobQueue } from '@pilo/jobs';
import { WEBHOOK_EVENT_ID_PREFIX } from '../domain/billing.constants.js';
import { ConfigurationNotFoundError, UnknownProviderError } from '../domain/errors.js';
import { WebhookEvent } from '../domain/webhook-event.js';
import { PROCESS_WEBHOOK_EVENT_JOB } from './billing.constants.js';
import { providerFor } from './provider-for.js';
import type {
  BillingProvidersRegistry,
  Clock,
  InApplication,
  PresentedProviderConfiguration,
  ProviderConfigurationRepository,
  ProviderEvent,
  ReceiveWebhookInput,
  WebhookEventRepository,
} from './billing.types.js';

// The inbox (ADR-009 § 6). The URL names the configuration, active or not: an account the SaaS
// moved away from still sends renewals, failures, refunds and retries for its customers. The
// signature is verified with that configuration's secret, each provider event is stored once
// per configuration, then processed by the worker. Acknowledged quickly so the provider does
// not retry for nothing. No payload is kept: processing re-reads the provider's state.
//
// The provider's call names no application: the route is public and the configuration's key
// is unique within its application only (#464). The configuration whose secret verifies the
// signature is the one meant, and the event is stored and processed for its application.
//
// A resend of an event whose processing failed queues it again (#469): processing re-reads the
// provider's state, so once the admin fixed the cause, the provider's resend completes it.
export class ReceiveWebhook {
  constructor(
    private readonly deps: {
      configurations: ProviderConfigurationRepository;
      registry: BillingProvidersRegistry;
      cipher: SecretCipher;
      events: WebhookEventRepository;
      queue: JobQueue;
      clock?: Clock;
      inApplication?: InApplication;
    },
  ) {}

  async execute(input: ReceiveWebhookInput): Promise<{ duplicate: boolean }> {
    const { configurations, registry, events, queue } = this.deps;
    if (!registry.supports(input.provider)) {
      throw new UnknownProviderError(input.provider);
    }
    // A retired configuration has no obligation left: its address answers like an unknown one.
    const candidates = (await configurations.findPresented(input.configurationKey)).filter(
      ({ configuration }) =>
        configuration.provider === input.provider && configuration.status !== 'RETIRED',
    );
    if (candidates.length === 0) {
      throw new ConfigurationNotFoundError();
    }
    const { presented, providerEvent } = await this.verified(candidates, input);
    const { configuration, applicationId } = presented;
    const inApplication = this.deps.inApplication ?? ((_, work) => work());
    return inApplication(applicationId, async () => {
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
        const stored = await events.findByExternalId(configuration.id, providerEvent.id);
        if (stored?.isFailed) {
          await queue.enqueue(PROCESS_WEBHOOK_EVENT_JOB, { webhookEventId: stored.id });
        }
        return { duplicate: true };
      }
      await queue.enqueue(PROCESS_WEBHOOK_EVENT_JOB, { webhookEventId: event.id });
      return { duplicate: false };
    });
  }

  // The first candidate whose secret verifies the signature; otherwise the last refusal.
  private async verified(
    candidates: PresentedProviderConfiguration[],
    input: ReceiveWebhookInput,
  ): Promise<{ presented: PresentedProviderConfiguration; providerEvent: ProviderEvent }> {
    let refusal: unknown;
    // One after the other: the first that verifies is enough.
    /* oxlint-disable no-await-in-loop */
    for (const presented of candidates) {
      const provider = providerFor(this.deps.registry, this.deps.cipher, presented.configuration);
      try {
        return {
          presented,
          providerEvent: await provider.verifyWebhook(input.rawBody, input.headers),
        };
      } catch (error) {
        refusal = error;
      }
    }
    /* oxlint-enable no-await-in-loop */
    throw refusal;
  }
}
