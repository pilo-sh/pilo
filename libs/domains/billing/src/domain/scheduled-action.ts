import type { ScheduledActionState, ScheduledActionType } from './billing.types.js';

// A planned billing action (docs/BILLING.md § 5.3): its row is the business truth, pg-boss only
// wakes it up. Executing a done or cancelled action is a no-op, so a job firing late, twice, or
// after a recovery changes nothing.
export class ScheduledAction {
  private constructor(private state: ScheduledActionState) {}

  static plan(input: {
    id: string;
    organizationId: string;
    billingSubscriptionId: string;
    type: ScheduledActionType;
    executeAt: Date;
    deduplicationKey: string;
    now: Date;
  }): ScheduledAction {
    return new ScheduledAction({
      id: input.id,
      organizationId: input.organizationId,
      billingSubscriptionId: input.billingSubscriptionId,
      type: input.type,
      executeAt: input.executeAt,
      status: 'PENDING',
      deduplicationKey: input.deduplicationKey,
      createdAt: input.now,
      doneAt: null,
    });
  }

  static restore(state: ScheduledActionState): ScheduledAction {
    return new ScheduledAction({ ...state });
  }

  get id(): string {
    return this.state.id;
  }

  get isPending(): boolean {
    return this.state.status === 'PENDING';
  }

  get billingSubscriptionId(): string {
    return this.state.billingSubscriptionId;
  }

  get executeAt(): Date {
    return this.state.executeAt;
  }

  done(now: Date): void {
    this.state = { ...this.state, status: 'DONE', doneAt: now };
  }

  // Nothing left to do (e.g. the payment was recovered before the deadline).
  cancelled(now: Date): void {
    if (this.state.status === 'PENDING') {
      this.state = { ...this.state, status: 'CANCELLED', doneAt: now };
    }
  }

  toState(): ScheduledActionState {
    return { ...this.state };
  }
}
