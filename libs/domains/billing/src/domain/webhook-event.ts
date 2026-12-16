import { WEBHOOK_ERROR_MAX_LENGTH } from './billing.constants.js';
import type { WebhookEventKind, WebhookEventState } from './billing.types.js';

// A provider event in the inbox: stored once per provider event id, then processed by the
// worker, which re-reads the provider's current state rather than trusting the event.
export class WebhookEvent {
  private constructor(private state: WebhookEventState) {}

  static receive(input: {
    id: string;
    providerConfigurationId: string;
    externalEventId: string;
    type: string;
    kind: WebhookEventKind | null;
    externalObjectId: string | null;
    now: Date;
  }): WebhookEvent {
    return new WebhookEvent({
      id: input.id,
      providerConfigurationId: input.providerConfigurationId,
      externalEventId: input.externalEventId,
      type: input.type,
      kind: input.kind,
      externalObjectId: input.externalObjectId,
      status: 'RECEIVED',
      attempts: 0,
      lastError: null,
      receivedAt: input.now,
      processedAt: null,
    });
  }

  static restore(state: WebhookEventState): WebhookEvent {
    return new WebhookEvent({ ...state });
  }

  get id(): string {
    return this.state.id;
  }

  get type(): string {
    return this.state.type;
  }

  get kind(): WebhookEventKind | null {
    return this.state.kind;
  }

  get providerConfigurationId(): string {
    return this.state.providerConfigurationId;
  }

  get externalObjectId(): string | null {
    return this.state.externalObjectId;
  }

  // Its processing failed: once the cause is fixed, it may be processed again (#469).
  get isFailed(): boolean {
    return this.state.status === 'FAILED';
  }

  get isDone(): boolean {
    return this.state.status === 'PROCESSED' || this.state.status === 'IGNORED';
  }

  processed(now: Date): void {
    this.finish('PROCESSED', now);
  }

  // No handler for this type (yet): nothing to do, not an error.
  ignored(now: Date): void {
    this.finish('IGNORED', now);
  }

  failed(error: string): void {
    this.state = {
      ...this.state,
      status: 'FAILED',
      attempts: this.state.attempts + 1,
      lastError: error.slice(0, WEBHOOK_ERROR_MAX_LENGTH),
    };
  }

  private finish(status: 'PROCESSED' | 'IGNORED', now: Date): void {
    this.state = {
      ...this.state,
      status,
      attempts: this.state.attempts + 1,
      lastError: null,
      processedAt: now,
    };
  }

  toState(): WebhookEventState {
    return { ...this.state };
  }
}
