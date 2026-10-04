import type { SecretCipher } from '@pilo-platform/encryption';
import { IdentityInvalidError } from '../domain/errors.js';
import {
  APPLE_PRIVATE_KEY_MAX_LENGTH,
  OAUTH_CLIENT_SECRET_MAX_LENGTH,
} from '../domain/identity.constants.js';
import { OAuthProviderSettings } from '../domain/oauth-provider-settings.js';
import type {
  Clock,
  ConfigureOAuthProviderInput,
  OAuthProviderRepository,
} from './identity.types.js';

// Admin: registers (or updates) the instance's OAuth client at a provider. Secrets (client
// secret, Apple private key) are encrypted before they are stored and never returned.
export class ConfigureOAuthProvider {
  constructor(
    private readonly providers: OAuthProviderRepository,
    private readonly cipher: SecretCipher,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: ConfigureOAuthProviderInput): Promise<OAuthProviderSettings> {
    const found = await this.providers.find(input.provider);
    // Stored secrets only carry over while the provider keeps its type.
    const current = found?.type === input.type ? found : null;
    const settings = OAuthProviderSettings.configure({
      provider: input.provider,
      type: input.type,
      displayName: input.displayName,
      clientId: input.clientId,
      encryptedClientSecret: this.secret(
        input.clientSecret,
        current?.encryptedClientSecret ?? null,
        OAUTH_CLIENT_SECRET_MAX_LENGTH,
        'clientSecret',
      ),
      encryptedPrivateKey: this.secret(
        input.privateKey,
        current?.encryptedPrivateKey ?? null,
        APPLE_PRIVATE_KEY_MAX_LENGTH,
        'privateKey',
      ),
      redirectUri: input.redirectUri,
      enabled: input.enabled,
      options: input.options,
      now: this.clock(),
    });
    await this.providers.save(settings);
    return settings;
  }

  private secret(
    value: string | undefined,
    stored: string | null,
    maxLength: number,
    field: string,
  ): string | null {
    if (value === undefined) {
      return stored;
    }
    if (value.length === 0 || value.length > maxLength) {
      throw new IdentityInvalidError(`${field} is invalid`);
    }
    return this.cipher.encrypt(value);
  }
}
