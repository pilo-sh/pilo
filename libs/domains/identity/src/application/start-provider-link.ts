import type { RateLimiter } from '@pilo/rate-limit';
import {
  OAuthProviderNotConfiguredError,
  SignInMethodAlreadyLinkedError,
} from '../domain/errors.js';
import { guardSignInMethodChange } from './current-password.js';
import type {
  AccountRepository,
  AttemptCounterRepository,
  Authenticator,
  Clock,
  OAuthProviderRepository,
  OAuthStart,
  StartProviderLinkInput,
} from './identity.types.js';
import { resolveSession } from './session-resolver.js';

// The signed-in person starts linking a provider to their account (#424): the provider URL to
// send the browser to, and a state only this session can complete. An account with a password
// proves it first: a stolen session must not be enough to add a lasting way in.
export class StartProviderLink {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly accounts: AccountRepository,
    private readonly providers: OAuthProviderRepository,
    private readonly counters: AttemptCounterRepository,
    private readonly rateLimiter: RateLimiter,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: StartProviderLinkInput): Promise<OAuthStart> {
    const { account } = await resolveSession(this.authenticator, this.accounts, input.sessionToken);
    await guardSignInMethodChange(
      {
        accounts: this.accounts,
        counters: this.counters,
        rateLimiter: this.rateLimiter,
        clock: this.clock,
      },
      { account, clientIp: input.clientIp, currentPassword: input.currentPassword },
      (currentPassword) => this.authenticator.checkPassword(input.sessionToken, currentPassword),
    );
    if (!(await this.providers.find(input.provider))?.enabled) {
      throw new OAuthProviderNotConfiguredError(input.provider);
    }
    const { providers } = await this.accounts.describeSignInMethods(account.id);
    if (providers.some((identity) => identity.provider === input.provider)) {
      throw new SignInMethodAlreadyLinkedError(input.provider);
    }
    return this.authenticator.startProviderLink(input.sessionToken, input.provider);
  }
}
