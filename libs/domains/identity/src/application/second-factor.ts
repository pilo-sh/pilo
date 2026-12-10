import type { SecretCipher } from '@pilo/encryption';
import { AttemptsLockedError, InvalidCodeError } from '../domain/errors.js';
import { ATTEMPT_POLICIES } from '../domain/identity.constants.js';
import type { SecondFactorProof, TwoFactorEnrolment } from '../domain/identity.types.js';
import { recordSuccess } from './attempts.js';
import type {
  AttemptCounterRepository,
  Clock,
  TwoFactorCodes,
  TwoFactorRepository,
} from './identity.types.js';

// Checks what proves a second factor (#432), within the account's attempt limit: 5 wrong codes or
// recovery codes lock every such check of the account for 15 minutes, whichever route they came
// through (the second step of a sign-in, turning two-factor on, turning it off).
// An attempt is counted before it is checked, by one statement of the database: requests sent
// together are each counted, so a burst never buys more guesses than the limit.
export class SecondFactor {
  constructor(
    private readonly twoFactors: TwoFactorRepository,
    private readonly codes: TwoFactorCodes,
    private readonly cipher: SecretCipher,
    private readonly counters: AttemptCounterRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  // Runs one check for an account. `check` answers null for a wrong code. `triesLeftElsewhere`
  // is how many tries another limit leaves after this one (a pending token's), for the answer.
  async attempt<T>(
    accountId: string,
    check: () => Promise<T | null>,
    triesLeftElsewhere = Number.POSITIVE_INFINITY,
  ): Promise<T> {
    const policy = ATTEMPT_POLICIES.twoFactorCode;
    const reserved = await this.counters.reserve(policy, accountId, this.clock());
    if (!reserved.allowed) {
      throw new AttemptsLockedError(policy.scope, reserved.retryAfterSeconds);
    }
    const result = await check();
    if (result === null) {
      if (reserved.failures >= policy.maxFailures) {
        throw new AttemptsLockedError(policy.scope, policy.lockSeconds);
      }
      throw new InvalidCodeError(
        Math.min(policy.maxFailures - reserved.failures, triesLeftElsewhere),
      );
    }
    const counter = await this.counters.find(policy.scope, accountId);
    if (counter) {
      await recordSuccess(this.counters, counter);
    }
    return result;
  }

  // The code of a pending setup: the time step it is for, to remember once two-factor is on.
  step(enrolment: TwoFactorEnrolment, code: string): number | null {
    return this.codes.stepOf(this.cipher.decrypt(enrolment.encryptedSecret), code, this.clock());
  }

  // A code of the authenticator application is accepted once: its time step is remembered, and
  // that step or an earlier one is refused afterwards. A recovery code is spent by its use.
  // `recoveryCodesRemaining` is null for a code of the application.
  prove(
    enrolment: TwoFactorEnrolment,
    proof: SecondFactorProof,
    triesLeftElsewhere?: number,
  ): Promise<{ recoveryCodesRemaining: number | null }> {
    return this.attempt(
      enrolment.accountId,
      () => this.check(enrolment, proof),
      triesLeftElsewhere,
    );
  }

  private async check(
    enrolment: TwoFactorEnrolment,
    proof: SecondFactorProof,
  ): Promise<{ recoveryCodesRemaining: number | null } | null> {
    const now = this.clock();
    if ('code' in proof) {
      const step = this.step(enrolment, proof.code);
      return step !== null && (await this.twoFactors.acceptStep(enrolment.accountId, step, now))
        ? { recoveryCodesRemaining: null }
        : null;
    }
    const hash = this.codes.recoveryCodeHash(enrolment.accountId, proof.recoveryCode);
    if (!this.codes.holds(enrolment.recoveryCodeHashes, hash)) {
      return null;
    }
    const remaining = await this.twoFactors.spendRecoveryCode(enrolment.accountId, hash, now);
    return remaining === null ? null : { recoveryCodesRemaining: remaining };
  }
}
