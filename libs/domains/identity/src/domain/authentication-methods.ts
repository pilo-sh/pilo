import { FIRST_STEP_METHODS, TWO_FACTOR_FIRST_STEPS } from './identity.constants.js';
import type { AuthenticationMethod } from './identity.types.js';

// The method of a sign-in's first step, as a pending second step recorded it (ADR-028 § 3). A
// step this release does not know (written by a later one) proves nothing it can name.
export function firstStepMethod(firstStep: string): AuthenticationMethod | null {
  if (firstStep.startsWith(TWO_FACTOR_FIRST_STEPS.oauthPrefix)) {
    return 'fed';
  }
  return Object.hasOwn(FIRST_STEP_METHODS, firstStep)
    ? FIRST_STEP_METHODS[firstStep as keyof typeof FIRST_STEP_METHODS]
    : null;
}
