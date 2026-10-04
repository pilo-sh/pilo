import { AttemptCounter } from '../domain/attempt-counter.js';
import { AttemptsLockedError } from '../domain/errors.js';
import type { AttemptPolicy, FailureOutcome } from '../domain/identity.types.js';
import type { AttemptCounterRepository } from './identity.types.js';

// Loads the counter of a subject and fails right away when it is locked.
export async function assertNotLocked(
  counters: AttemptCounterRepository,
  policy: AttemptPolicy,
  subject: string,
  now: Date,
): Promise<AttemptCounter> {
  const counter =
    (await counters.find(policy.scope, subject)) ?? AttemptCounter.start(policy.scope, subject);
  const lockedFor = counter.lockedFor(now);
  if (lockedFor !== null) {
    throw new AttemptsLockedError(policy.scope, lockedFor);
  }
  return counter;
}

// Records a failure; throws AttemptsLockedError when it locks the subject.
export async function recordFailure(
  counters: AttemptCounterRepository,
  counter: AttemptCounter,
  policy: AttemptPolicy,
  now: Date,
): Promise<Extract<FailureOutcome, { locked: false }>> {
  const outcome = counter.recordFailure(policy, now);
  await counters.save(counter);
  if (outcome.locked) {
    throw new AttemptsLockedError(policy.scope, outcome.retryAfterSeconds);
  }
  return outcome;
}

export async function recordSuccess(
  counters: AttemptCounterRepository,
  counter: AttemptCounter,
): Promise<void> {
  if (counter.toState().failures > 0) {
    counter.reset();
    await counters.save(counter);
  }
}
