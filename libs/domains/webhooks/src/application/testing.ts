import type { SecretCipher } from '@pilo/encryption';
import type { EnqueueOptions, JobDefinition, JobQueue } from '@pilo/jobs';
import { WebhookDelivery } from '../domain/webhook-delivery.js';
import { WebhookEndpoint } from '../domain/webhook-endpoint.js';
import type {
  WebhookAttemptOutcome,
  WebhookAttemptState,
  WebhookDeliveryState,
  WebhookEndpointState,
  WebhookEventState,
  WebhookSettingsState,
} from '../domain/webhooks.types.js';
import type {
  RecordedWebhookAttempt,
  WebhookDeliveryStore,
  WebhookDispatchStore,
  WebhookEndpointRepository,
  WebhookFanOut,
  WebhookRequest,
  WebhookSettingsRepository,
  WebhookTransport,
} from './webhooks.types.js';

export class InMemoryWebhookEndpoints implements WebhookEndpointRepository {
  readonly rows = new Map<string, WebhookEndpointState>();

  async list() {
    return [...this.rows.values()]
      .toSorted((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id))
      .map((row) => WebhookEndpoint.restore(row));
  }

  async find(id: string) {
    const row = this.rows.get(id);
    return row ? WebhookEndpoint.restore(row) : null;
  }

  async count() {
    return this.rows.size;
  }

  async save(endpoint: WebhookEndpoint) {
    this.rows.set(endpoint.id, endpoint.toState());
  }

  async delete(id: string) {
    return this.rows.delete(id);
  }
}

export class InMemoryWebhookSettings implements WebhookSettingsRepository {
  state: WebhookSettingsState = { allowPrivateAddresses: false, updatedAt: null };

  async get() {
    return { ...this.state };
  }

  async save(settings: WebhookSettingsState) {
    this.state = { ...settings };
  }
}

// Reversible, visibly not the plaintext.
export class ReversibleCipher implements SecretCipher {
  encrypt(plaintext: string): string {
    return `enc:${plaintext.split('').toReversed().join('')}`;
  }

  decrypt(ciphertext: string): string {
    return ciphertext.slice('enc:'.length).split('').toReversed().join('');
  }
}

// The outbox and deliveries in memory, over the endpoints' rows.
export class InMemoryWebhookDeliveries implements WebhookDispatchStore, WebhookDeliveryStore {
  readonly events = new Map<string, WebhookEventState & { dispatched: boolean }>();
  readonly deliveries = new Map<string, WebhookDeliveryState>();
  readonly attempts: WebhookAttemptState[] = [];

  constructor(private readonly endpoints: Map<string, WebhookEndpointState>) {}

  addEvent(event: WebhookEventState) {
    this.events.set(event.id, { ...event, dispatched: false });
  }

  async dispatch(limit: number, fanOut: WebhookFanOut) {
    const pending = [...this.events.values()].filter((event) => !event.dispatched).slice(0, limit);
    const endpoints = [...this.endpoints.values()]
      .filter((row) => row.enabled)
      .map((row) => WebhookEndpoint.restore(row));
    for (const event of pending) {
      for (const delivery of fanOut(event, endpoints)) {
        this.deliveries.set(delivery.id, delivery.toState());
      }
      event.dispatched = true;
    }
    return pending.length;
  }

  async claimDue(now: Date, until: Date, limit: number) {
    const due = [...this.deliveries.values()]
      .filter((row) => row.status === 'PENDING' && row.nextAttemptAt <= now)
      .slice(0, limit);
    for (const row of due) {
      row.nextAttemptAt = until;
    }
    return due.map((row) => row.id);
  }

  async purge(before: Date) {
    for (const event of this.events.values()) {
      if (event.occurredAt < before) {
        this.events.delete(event.id);
      }
    }
  }

  async load(deliveryId: string) {
    const delivery = this.deliveries.get(deliveryId);
    const event = delivery && this.events.get(delivery.eventId);
    const endpoint = delivery && this.endpoints.get(delivery.endpointId);
    return delivery && event && endpoint
      ? {
          delivery: WebhookDelivery.restore(delivery),
          event,
          endpoint: WebhookEndpoint.restore(endpoint),
        }
      : null;
  }

  async record(input: RecordedWebhookAttempt) {
    this.deliveries.set(input.delivery.id, input.delivery.toState());
    if (input.attempt) {
      this.attempts.push(input.attempt);
    }
    const endpoint = this.endpoints.get(input.endpointId);
    if (!endpoint || input.succeeded === null) {
      return;
    }
    if (input.succeeded) {
      endpoint.failingSince = null;
      return;
    }
    endpoint.failingSince ??= input.now;
    if (endpoint.enabled && endpoint.failingSince <= input.disableIfFailingSince) {
      Object.assign(endpoint, { enabled: false, disabledReason: 'FAILING', updatedAt: input.now });
    }
  }
}

// Answers the scripted outcomes in order (the last one again), and keeps the requests.
export class ScriptedTransport implements WebhookTransport {
  readonly requests: WebhookRequest[] = [];

  constructor(private readonly outcomes: WebhookAttemptOutcome[]) {}

  async send(request: WebhookRequest) {
    this.requests.push(request);
    return this.outcomes.length > 1 ? this.outcomes.shift()! : this.outcomes[0]!;
  }
}

export class RecordingQueue implements JobQueue {
  readonly jobs: { name: string; data: object; options?: EnqueueOptions }[] = [];

  async enqueue<TData extends object>(
    definition: JobDefinition<TData>,
    data: TData,
    options?: EnqueueOptions,
  ) {
    this.jobs.push({ name: definition.name, data, options });
    return `job_${this.jobs.length}`;
  }
}
