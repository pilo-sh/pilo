import { WEBHOOK_ERROR_MAX_LENGTH } from './billing.constants.js';
import type { WebhookEventState } from './billing.types.js';

// A provider event in the inbox: stored once per provider event id, then processed by the
// worker, which re-reads the provider's current state rather than trusting the event.
export class WebhookEvent {
  private constructor(private state: WebhookEventState) {}

  static receive(input: {
    id: string;
    providerConfigurationId: string;
    externalEventId: string;
    type: string;
    externalObjectId: string | null;
    now: Date;
  }): WebhookEvent {
    return new WebhookEvent({
      id: input.id,
      providerConfigurationId: input.providerConfigurationId,
      externalEventId: input.externalEventId,
      type: input.type,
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
