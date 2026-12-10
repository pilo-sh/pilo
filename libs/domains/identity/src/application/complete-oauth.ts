import type { RateLimiter } from '@pilo/rate-limit';
import {
  AccountNotFoundError,
  OAuthDeniedError,
  OAuthEmailAlreadyUsedError,
  OAuthEmailMissingError,
  OAuthFailedError,
  OAuthProviderNotConfiguredError,
  OAuthStateInvalidError,
} from '../domain/errors.js';
import { TWO_FACTOR_FIRST_STEPS } from '../domain/identity.constants.js';
import { IDENTITY_RATE_LIMITS } from './identity.constants.js';
import type {
  AccountRepository,
  Authenticator,
  CompleteOAuthInput,
  OAuthProviderRepository,
  SignedIn,
} from './identity.types.js';
import type { SecondStep } from './second-step.js';
import { refuseSuspended } from './suspension.js';

// Second step: exchanges the provider's code (received by the caller on its callback page),
// then signs the person in, creating the account the first time. The provider is a first step
// like a password: an account with two-factor authentication on gets no session from it (#432),
// and the answer is that a second step is required.
export class CompleteOAuth {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly accounts: AccountRepository,
    private readonly providers: OAuthProviderRepository,
    private readonly rateLimiter: RateLimiter,
    private readonly secondStep: SecondStep,
  ) {}

  async execute(input: CompleteOAuthInput): Promise<SignedIn> {
    await this.rateLimiter.consume(IDENTITY_RATE_LIMITS.oauthCallbackPerIp, input.clientIp);
    if (!(await this.providers.find(input.provider))?.enabled) {
      throw new OAuthProviderNotConfiguredError(input.provider);
    }
    const result = await this.authenticator.completeOAuth(input.provider, {
      state: input.state,
      code: input.code,
      error: input.error,
      user: input.user,
    });
    switch (result.status) {
      case 'denied':
        throw new OAuthDeniedError();
      case 'state-invalid':
        throw new OAuthStateInvalidError();
      case 'email-already-used':
        throw new OAuthEmailAlreadyUsedError();
      case 'email-missing':
        throw new OAuthEmailMissingError();
      case 'failed':
        throw new OAuthFailedError(result.reason);
      case 'second-factor-required':
        return this.secondStep.require(
          result.accountId,
          `${TWO_FACTOR_FIRST_STEPS.oauthPrefix}${input.provider}`,
        );
      case 'signed-in': {
        const account = await this.accounts.findById(result.session.accountId);
        if (!account) {
          throw new AccountNotFoundError();
        }
        return refuseSuspended(this.authenticator, { session: result.session, account });
      }
    }
  }
}
