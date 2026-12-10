import type { Account } from '../domain/account.js';
import {
  CurrentPasswordRequiredError,
  InvalidCurrentPasswordError,
  PasswordNotSetError,
} from '../domain/errors.js';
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

// A signed-in person changes how their account is entered (#424): linking or unlinking a provider.
// An account with a password proves it, exactly as above (same counter, same limits), so a stolen
// session is not enough. An account that signs in with providers only has none to prove: the
// change is only counted per visitor IP.
export async function guardSignInMethodChange(
  ports: CurrentPasswordPorts,
  input: { account: Account; clientIp: string; currentPassword: string | undefined },
  check: (currentPassword: string) => Promise<boolean>,
): Promise<void> {
  const { currentPassword } = input;
  const methods = await ports.accounts.signInMethods(input.account.id);
  if (methods.includes(PASSWORD_SIGN_IN_METHOD) && currentPassword !== undefined) {
    await guardCurrentPassword(ports, input, () => check(currentPassword));
    return;
  }
  await ports.rateLimiter.consume(IDENTITY_RATE_LIMITS.currentPasswordPerIp, input.clientIp);
  if (methods.includes(PASSWORD_SIGN_IN_METHOD)) {
    throw new CurrentPasswordRequiredError();
  }
}
