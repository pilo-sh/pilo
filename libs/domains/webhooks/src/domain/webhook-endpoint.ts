import { WebhooksInvalidError } from './errors.js';
import { WEBHOOK_DESCRIPTION_MAX_LENGTH, WEBHOOK_EVENT_TYPES } from './webhooks.constants.js';
import type {
  WebhookEndpointChanges,
  WebhookEndpointState,
  WebhookEventType,
} from './webhooks.types.js';

// An HTTPS endpoint the admin registers to receive signed events (ADR-018). Its URL is checked
// by assertEndpointUrl before it reaches here.
export class WebhookEndpoint {
  private constructor(private state: WebhookEndpointState) {}

  static create(input: {
    id: string;
    url: string;
    description?: string | null;
    eventTypes: string[];
    encryptedSecret: string;
    now: Date;
  }): WebhookEndpoint {
    return new WebhookEndpoint({
      id: input.id,
      url: input.url,
      description: normalizeDescription(input.description ?? null),
      eventTypes: assertEventTypes(input.eventTypes),
      encryptedSecret: input.encryptedSecret,
      enabled: true,
      disabledReason: null,
      failingSince: null,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  static restore(state: WebhookEndpointState): WebhookEndpoint {
    return new WebhookEndpoint({ ...state, eventTypes: [...state.eventTypes] });
  }

  // Re-enabling clears the failure record: deliveries start again from a clean state.
  change(changes: WebhookEndpointChanges, now: Date): void {
    const next = { ...this.state, updatedAt: now };
    if (changes.url !== undefined) {
      next.url = changes.url;
    }
    if (changes.description !== undefined) {
      next.description = normalizeDescription(changes.description);
    }
    if (changes.eventTypes !== undefined) {
      next.eventTypes = assertEventTypes(changes.eventTypes);
    }
    if (changes.enabled === true) {
      Object.assign(next, { enabled: true, disabledReason: null, failingSince: null });
    }
    if (changes.enabled === false && this.state.enabled) {
      Object.assign(next, { enabled: false, disabledReason: 'MANUAL' });
    }
    this.state = next;
  }

  rotateSecret(encryptedSecret: string, now: Date): void {
    this.state = { ...this.state, encryptedSecret, updatedAt: now };
  }

  // Only an enabled endpoint receives events, and only the types it ticked (no wildcard).
  receives(type: WebhookEventType): boolean {
    return this.state.enabled && this.state.eventTypes.includes(type);
  }

  get isEnabled(): boolean {
    return this.state.enabled;
  }

  get url(): string {
    return this.state.url;
  }

  get encryptedSecret(): string {
    return this.state.encryptedSecret;
  }

  get id(): string {
    return this.state.id;
  }

  toState(): WebhookEndpointState {
    return { ...this.state, eventTypes: [...this.state.eventTypes] };
  }
}

function normalizeDescription(description: string | null): string | null {
  const trimmed = description?.trim() ?? '';
  if (trimmed.length > WEBHOOK_DESCRIPTION_MAX_LENGTH) {
    throw new WebhooksInvalidError(
      `description must contain at most ${WEBHOOK_DESCRIPTION_MAX_LENGTH} characters`,
      'description',
    );
  }
  return trimmed === '' ? null : trimmed;
}

// At least one type, each known, each once; kept in the catalog's order.
function assertEventTypes(eventTypes: string[]): WebhookEventType[] {
  if (eventTypes.length === 0) {
    throw new WebhooksInvalidError('eventTypes must name at least one event type', 'eventTypes');
  }
  const unknown = eventTypes.filter((type) => !isEventType(type));
  if (unknown.length > 0) {
    throw new WebhooksInvalidError(`Unknown event types: ${unknown.join(', ')}`, 'eventTypes');
  }
  return WEBHOOK_EVENT_TYPES.filter((type) => eventTypes.includes(type));
}

function isEventType(type: string): type is WebhookEventType {
  return (WEBHOOK_EVENT_TYPES as readonly string[]).includes(type);
}
