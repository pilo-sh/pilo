import {
  AccountNotFoundError,
  AccountSuspendedError,
  TwoFactorRequiredError,
} from '../domain/errors.js';
import { TWO_FACTOR_CHALLENGE_TTL_SECONDS } from '../domain/identity.constants.js';
import type {
  AccountRepository,
  Clock,
  TwoFactorChallengeRepository,
  TwoFactorCodes,
} from './identity.types.js';

// What a sign-in answers once its first step was passed by an account with two-factor
// authentication on (#432): no session, and a pending token for the second step. The token is
// opaque, lives 5 minutes, is stored as a digest, and names the account and how the first step
// was passed. It opens nothing by itself.
export class SecondStep {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly challenges: TwoFactorChallengeRepository,
    private readonly codes: TwoFactorCodes,
    private readonly clock: Clock = () => new Date(),
  ) {}

  // Always throws: TwoFactorRequiredError with the pending token, or the refusal of a suspended
  // account, which no second step would let in.
  async require(accountId: string, firstStep: string): Promise<never> {
    const account = await this.accounts.findById(accountId);
    if (!account) {
      throw new AccountNotFoundError();
    }
    if (account.isSuspended) {
      throw new AccountSuspendedError();
    }
    const now = this.clock();
    const { token, hash } = this.codes.newPendingToken();
    const expiresAt = new Date(now.getTime() + TWO_FACTOR_CHALLENGE_TTL_SECONDS * 1000);
    await this.challenges.create(
      { tokenHash: hash, accountId: account.id, firstStep, failures: 0, expiresAt },
      now,
    );
    throw new TwoFactorRequiredError(token, expiresAt);
  }

  // The sign-ins of an account that wait for their second step are over.
  forget(accountId: string): Promise<void> {
    return this.challenges.deleteOf(accountId);
  }
}
