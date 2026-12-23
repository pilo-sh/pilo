import type { RateLimiter } from '@pilo/rate-limit';
import {
  AccountSuspendedError,
  AttemptsLockedError,
  TwoFactorTokenInvalidError,
} from '../domain/errors.js';
import { firstStepMethod } from '../domain/authentication-methods.js';
import { TWO_FACTOR_CHALLENGE_MAX_FAILURES } from '../domain/identity.constants.js';
import { IDENTITY_RATE_LIMITS } from './identity.constants.js';
import type {
  AccountRepository,
  Authenticator,
  Clock,
  CompleteTwoFactorInput,
  SecondStepSignedIn,
  TwoFactorChallengeRepository,
  TwoFactorCodes,
  TwoFactorRepository,
} from './identity.types.js';
import type { SecondFactor } from './second-factor.js';

// The second step of a sign-in (#432): the pending token of the first step, and a code of the
// authenticator application or a recovery code. Only then is a session opened.
// A pending token takes 5 wrong codes at most and is spent by the fifth, by the account's lock
// (5 wrong codes → 15 minutes, counted across its pending tokens) and by its use: the person then
// signs in again. Counted per visitor address too. A try of the token and an attempt of the
// account are both taken before the code is checked, each by one statement: requests sent
// together with one token never get more than its five tries.
export class CompleteTwoFactor {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly accounts: AccountRepository,
    private readonly rateLimiter: RateLimiter,
    private readonly twoFactors: TwoFactorRepository,
    private readonly challenges: TwoFactorChallengeRepository,
    private readonly codes: TwoFactorCodes,
    private readonly secondFactor: SecondFactor,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: CompleteTwoFactorInput): Promise<SecondStepSignedIn> {
    await this.rateLimiter.consume(IDENTITY_RATE_LIMITS.twoFactorCodePerIp, input.clientIp);
    const tokenHash = this.codes.pendingTokenHash(input.pendingToken);
    const challenge = await this.challenges.find(tokenHash);
    if (!challenge || challenge.expiresAt <= this.clock()) {
      throw new TwoFactorTokenInvalidError();
    }
    const account = await this.accounts.findById(challenge.accountId);
    const enrolment = account ? await this.twoFactors.find(account.id) : null;
    // Two-factor was turned off since the first step: that sign-in is over, a new one needs none.
    if (!account || !enrolment || enrolment.enabledAt === null) {
      await this.challenges.consume(tokenHash);
      throw new TwoFactorTokenInvalidError();
    }
    if (account.isSuspended) {
      await this.challenges.consume(tokenHash);
      throw new AccountSuspendedError();
    }

    const tries = await this.challenges.spendTry(tokenHash, TWO_FACTOR_CHALLENGE_MAX_FAILURES);
    if (tries === null) {
      await this.challenges.consume(tokenHash);
      throw new TwoFactorTokenInvalidError();
    }
    let proven: { recoveryCodesRemaining: number | null };
    try {
      proven = await this.secondFactor.prove(
        enrolment,
        'code' in input ? { code: input.code } : { recoveryCode: input.recoveryCode },
        TWO_FACTOR_CHALLENGE_MAX_FAILURES - tries,
      );
    } catch (error) {
      // Spent by its last try, and by the account's lock.
      if (error instanceof AttemptsLockedError || tries >= TWO_FACTOR_CHALLENGE_MAX_FAILURES) {
        await this.challenges.consume(tokenHash);
      }
      throw error;
    }
    // Spent by this request and no other: two requests with one token open one session.
    if (!(await this.challenges.consume(tokenHash))) {
      throw new TwoFactorTokenInvalidError();
    }
    // The session records both steps (ADR-028 § 3).
    const first = firstStepMethod(challenge.firstStep);
    const second = 'code' in input ? 'otp' : 'rec';
    const session = await this.authenticator.openSession(
      account.id,
      first === null ? [second] : [first, second],
    );
    return { session, account, recoveryCodesRemaining: proven.recoveryCodesRemaining };
  }
}
