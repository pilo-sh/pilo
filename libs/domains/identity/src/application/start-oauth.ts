import type { RateLimiter } from '@pilo/rate-limit';
import { assertLocale } from '../domain/account.js';
import { OAuthProviderNotConfiguredError } from '../domain/errors.js';
import { DEFAULT_LOCALE } from '../domain/identity.constants.js';
import type { OAuthProviderId } from '../domain/identity.types.js';
import { IDENTITY_RATE_LIMITS } from './identity.constants.js';
import type { Authenticator, OAuthProviderRepository, OAuthStart } from './identity.types.js';

// First step of OAuth sign-in: the provider URL to send the browser to, and the state to
// bind to that browser.
export class StartOAuth {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly providers: OAuthProviderRepository,
    private readonly rateLimiter: RateLimiter,
  ) {}

  async execute(input: {
    provider: OAuthProviderId;
    locale?: string;
    clientIp: string;
  }): Promise<OAuthStart> {
    const locale = assertLocale(input.locale ?? DEFAULT_LOCALE);
    await this.rateLimiter.consume(IDENTITY_RATE_LIMITS.oauthStartPerIp, input.clientIp);
    if (!(await this.providers.find(input.provider))?.enabled) {
      throw new OAuthProviderNotConfiguredError(input.provider);
    }
    return this.authenticator.startOAuth(input.provider, locale);
  }
}
