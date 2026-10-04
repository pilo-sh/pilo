import type { AttemptCounterState, AttemptPolicy, FailureOutcome } from './identity.types.js';

function secondsUntil(date: Date, now: Date): number {
  return Math.max(1, Math.ceil((date.getTime() - now.getTime()) / 1000));
}

// Consecutive failures of one subject (an email address) for one scope (sign-in, code
// verification). Reaching the policy's maximum locks the subject; a success or the end of the
// lock starts over.
export class AttemptCounter {
  private constructor(private state: AttemptCounterState) {}

  static start(scope: string, subject: string): AttemptCounter {
    return new AttemptCounter({ scope, subject, failures: 0, lockedUntil: null });
  }

  static restore(state: AttemptCounterState): AttemptCounter {
    return new AttemptCounter({ ...state });
  }

  // Seconds left before a new attempt is allowed, or null when not locked.
  lockedFor(now: Date): number | null {
    return this.state.lockedUntil && this.state.lockedUntil > now
      ? secondsUntil(this.state.lockedUntil, now)
      : null;
  }

  recordFailure(policy: AttemptPolicy, now: Date): FailureOutcome {
    const lockExpired = this.state.lockedUntil !== null && this.state.lockedUntil <= now;
    const failures = (lockExpired ? 0 : this.state.failures) + 1;
    if (failures >= policy.maxFailures) {
      const lockedUntil = new Date(now.getTime() + policy.lockSeconds * 1000);
      this.state = { ...this.state, failures, lockedUntil };
      return { locked: true, retryAfterSeconds: policy.lockSeconds };
    }
    this.state = { ...this.state, failures, lockedUntil: null };
    return { locked: false, remainingAttempts: policy.maxFailures - failures };
  }

  reset(): void {
    this.state = { ...this.state, failures: 0, lockedUntil: null };
  }

  toState(): AttemptCounterState {
    return { ...this.state };
  }
}
