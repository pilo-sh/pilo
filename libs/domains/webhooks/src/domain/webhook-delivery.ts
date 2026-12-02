import { WebhookDeliveryPendingError } from './errors.js';
import {
  HTTP_SUCCESS_MAX,
  HTTP_SUCCESS_MIN,
  MS_PER_SECOND,
  WEBHOOK_RETRY_DELAYS_SECONDS,
} from './webhooks.constants.js';
import type { WebhookAttemptOutcome, WebhookDeliveryState } from './webhooks.types.js';

// One event to one endpoint (ADR-018 § 3): any 2xx answer is a success; otherwise it is tried
// again after each delay of WEBHOOK_RETRY_DELAYS_SECONDS, then it has failed.
export class WebhookDelivery {
  private constructor(private state: WebhookDeliveryState) {}

  static create(input: { id: string; eventId: string; endpointId: string; now: Date }) {
    return new WebhookDelivery({
      id: input.id,
      eventId: input.eventId,
      endpointId: input.endpointId,
      status: 'PENDING',
      attempts: 0,
      nextAttemptAt: input.now,
      lastAttemptAt: null,
      createdAt: input.now,
    });
  }

  static restore(state: WebhookDeliveryState): WebhookDelivery {
    return new WebhookDelivery({ ...state });
  }

  get id(): string {
    return this.state.id;
  }

  get isPending(): boolean {
    return this.state.status === 'PENDING';
  }

  // Records an attempt. True when the endpoint answered with a success.
  record(outcome: WebhookAttemptOutcome, now: Date): boolean {
    const succeeded = isSuccess(outcome);
    const attempts = this.state.attempts + 1;
    const delay = WEBHOOK_RETRY_DELAYS_SECONDS[attempts - 1];
    this.state = {
      ...this.state,
      attempts,
      lastAttemptAt: now,
      status: succeeded ? 'SUCCEEDED' : delay === undefined ? 'FAILED' : 'PENDING',
      nextAttemptAt:
        succeeded || delay === undefined ? now : new Date(now.getTime() + delay * MS_PER_SECOND),
    };
    return succeeded;
  }

  // Its endpoint was turned off: nothing more is tried (the admin may resend it later).
  abandon(now: Date): void {
    this.state = { ...this.state, status: 'FAILED', nextAttemptAt: now };
  }

  // The admin sends it again: tried at once, with the whole retry schedule. The attempts
  // already made stay in the log.
  resend(now: Date): void {
    if (this.isPending) {
      throw new WebhookDeliveryPendingError();
    }
    this.state = { ...this.state, status: 'PENDING', attempts: 0, nextAttemptAt: now };
  }

  toState(): WebhookDeliveryState {
    return { ...this.state };
  }
}

function isSuccess(outcome: WebhookAttemptOutcome): boolean {
  return (
    outcome.error === null &&
    outcome.httpStatus !== null &&
    outcome.httpStatus >= HTTP_SUCCESS_MIN &&
    outcome.httpStatus <= HTTP_SUCCESS_MAX
  );
}
