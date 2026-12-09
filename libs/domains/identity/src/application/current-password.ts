import type { Account } from '../domain/account.js';
import { InvalidCurrentPasswordError, PasswordNotSetError } from '../domain/errors.js';
import { ATTEMPT_POLICIES, PASSWORD_SIGN_IN_METHOD } from '../domain/identity.constants.js';
import { assertNotLocked, recordFailure, recordSuccess } from './attempts.js';
import { IDENTITY_RATE_LIMITS } from './identity.constants.js';
import type { CurrentPasswordPorts } from './identity.types.js';

// A signed-in person proves their current password before a sensitive change (#404). `attempt`
// checks it (or changes it) and tells whether it was right. Limited like sign-in: per visitor IP,
// and 5 wrong passwords lock the account's checks for 60 seconds, so a stolen session cannot guess
// at will. An account that signs in with a provider only has no password: refused before any count.
export async function guardCurrentPassword(
  ports: CurrentPasswordPorts,
  input: { account: Account; clientIp: string },
  attempt: () => Promise<boolean>,
): Promise<void> {
  await ports.rateLimiter.consume(IDENTITY_RATE_LIMITS.currentPasswordPerIp, input.clientIp);
  const methods = await ports.accounts.signInMethods(input.account.id);
  if (!methods.includes(PASSWORD_SIGN_IN_METHOD)) {
    throw new PasswordNotSetError();
  }
  const policy = ATTEMPT_POLICIES.currentPassword;
  const counter = await assertNotLocked(ports.counters, policy, input.account.id, ports.clock());
  if (!(await attempt())) {
    const { remainingAttempts } = await recordFailure(
      ports.counters,
      counter,
      policy,
      ports.clock(),
    );
    throw new InvalidCurrentPasswordError(remainingAttempts);
  }
  await recordSuccess(ports.counters, counter);
}
