import type { SecretCipher } from '@pilo-platform/encryption';
import { IdentityInvalidError } from '../domain/errors.js';
import { OAUTH_CLIENT_SECRET_MAX_LENGTH } from '../domain/identity.constants.js';
import { OAuthProviderSettings } from '../domain/oauth-provider-settings.js';
import type {
  Clock,
  ConfigureOAuthProviderInput,
  OAuthProviderRepository,
} from './identity.types.js';

// Admin: registers (or updates) the instance's OAuth client at a provider. The client
// secret is encrypted before it is stored and never returned.
export class ConfigureOAuthProvider {
  constructor(
    private readonly providers: OAuthProviderRepository,
    private readonly cipher: SecretCipher,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: ConfigureOAuthProviderInput): Promise<OAuthProviderSettings> {
    const current = await this.providers.find(input.provider);
    let encryptedClientSecret: string;
    if (input.clientSecret === undefined) {
      if (!current) {
        throw new IdentityInvalidError('clientSecret is required to configure a provider');
      }
      encryptedClientSecret = current.encryptedClientSecret;
    } else {
      if (
        input.clientSecret.length === 0 ||
        input.clientSecret.length > OAUTH_CLIENT_SECRET_MAX_LENGTH
      ) {
        throw new IdentityInvalidError('clientSecret is invalid');
      }
      encryptedClientSecret = this.cipher.encrypt(input.clientSecret);
    }
    const settings = OAuthProviderSettings.configure({
      provider: input.provider,
      clientId: input.clientId,
      encryptedClientSecret,
      redirectUri: input.redirectUri,
      enabled: input.enabled,
      now: this.clock(),
    });
    await this.providers.save(settings);
    return settings;
  }
}
