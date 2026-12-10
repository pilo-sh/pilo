import type { RateLimiter } from '@pilo/rate-limit';
import {
  OAuthDeniedError,
  OAuthEmailMissingError,
  OAuthFailedError,
  OAuthProviderNotConfiguredError,
  OAuthStateInvalidError,
  ProviderIdentityInUseError,
  SignInMethodAlreadyLinkedError,
} from '../domain/errors.js';
import type { SignInMethods } from '../domain/identity.types.js';
import { IDENTITY_RATE_LIMITS } from './identity.constants.js';
import type {
  AccountRepository,
  Authenticator,
  CompleteProviderLinkInput,
  OAuthProviderRepository,
} from './identity.types.js';
import { resolveSession } from './session-resolver.js';

// The signed-in person finishes linking a provider (#424), with what the provider put on the
// caller's callback page. Only the session and the account that started the link complete it.
// The account keeps its address, no account is merged and nobody is signed in: the answer is
// the account's sign-in methods. Its address is told by the authenticator (#219).
export class CompleteProviderLink {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly accounts: AccountRepository,
    private readonly providers: OAuthProviderRepository,
    private readonly rateLimiter: RateLimiter,
  ) {}

  async execute(input: CompleteProviderLinkInput): Promise<SignInMethods> {
    const { session, account } = await resolveSession(
      this.authenticator,
      this.accounts,
      input.sessionToken,
    );
    await this.rateLimiter.consume(IDENTITY_RATE_LIMITS.oauthCallbackPerIp, input.clientIp);
    if (!(await this.providers.find(input.provider))?.enabled) {
      throw new OAuthProviderNotConfiguredError(input.provider);
    }
    const result = await this.authenticator.completeProviderLink(
      input.provider,
      { state: input.state, code: input.code, error: input.error, user: input.user },
      { accountId: account.id, sessionId: session.sessionId },
    );
    switch (result.status) {
      case 'denied':
        throw new OAuthDeniedError();
      case 'state-invalid':
        throw new OAuthStateInvalidError();
      case 'already-linked':
        throw new SignInMethodAlreadyLinkedError(input.provider);
      case 'identity-in-use':
        throw new ProviderIdentityInUseError();
      case 'email-missing':
        throw new OAuthEmailMissingError();
      case 'failed':
        throw new OAuthFailedError(result.reason);
      case 'linked':
        return this.accounts.describeSignInMethods(account.id);
    }
  }
}
