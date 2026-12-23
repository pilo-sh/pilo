import type { RateLimiter } from '@pilo/rate-limit';
import { LastSignInMethodError, SignInMethodNotLinkedError } from '../domain/errors.js';
import { guardSignInMethodChange } from './current-password.js';
import type {
  AccountRepository,
  AttemptCounterRepository,
  Authenticator,
  Clock,
  IdentityEmailNotifier,
  OAuthProviderRepository,
  UnlinkProviderInput,
} from './identity.types.js';
import { resolveSession } from './session-resolver.js';

// The signed-in person removes a provider from their account (#424), unless it is its only way
// to sign in. An account with a password proves it, like its other sensitive changes. The
// person's other sessions end (one of them may have been opened through that provider), the one
// used stays, and the account's address is told.
export class UnlinkProvider {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly accounts: AccountRepository,
    private readonly providers: OAuthProviderRepository,
    private readonly counters: AttemptCounterRepository,
    private readonly rateLimiter: RateLimiter,
    private readonly notifier: IdentityEmailNotifier,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: UnlinkProviderInput): Promise<void> {
    const { session, account } = await resolveSession(
      this.authenticator,
      this.accounts,
      input.sessionToken,
    );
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
    switch (await this.accounts.unlinkProvider(account.id, input.provider)) {
      case 'not-linked':
        throw new SignInMethodNotLinkedError(input.provider);
      case 'last-method':
        throw new LastSignInMethodError();
      case 'unlinked':
        break;
    }
    await this.authenticator.revokeOtherSessions(
      account.id,
      session.sessionId,
      'credentials_changed',
    );
    // A provider the instance no longer configures is named by its id.
    const settings = await this.providers.find(input.provider);
    await this.notifier.sendSignInMethodUnlinked({
      email: account.email,
      firstName: account.firstName,
      locale: account.locale,
      providerName: settings?.toState().displayName ?? input.provider,
    });
  }
}
