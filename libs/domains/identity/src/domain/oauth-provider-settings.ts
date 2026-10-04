import {
  OAUTH_CLIENT_ID_MAX_LENGTH,
  URL_TEMPLATE_MAX_LENGTH,
  URL_TEMPLATE_PROTOCOLS,
} from './identity.constants.js';
import type { OAuthProviderName, OAuthProviderState } from './identity.types.js';
import { IdentityInvalidError } from './errors.js';

function assertRedirectUri(uri: string): void {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    throw new IdentityInvalidError('redirectUri must be an absolute URL');
  }
  if (!URL_TEMPLATE_PROTOCOLS.includes(url.protocol) || uri.length > URL_TEMPLATE_MAX_LENGTH) {
    throw new IdentityInvalidError('redirectUri must be an http(s) URL');
  }
}

// OAuth client registered by the instance at a provider, managed through the admin API.
export class OAuthProviderSettings {
  private constructor(private readonly state: OAuthProviderState) {}

  static configure(input: {
    provider: OAuthProviderName;
    clientId: string;
    encryptedClientSecret: string;
    redirectUri: string;
    enabled: boolean;
    now: Date;
  }): OAuthProviderSettings {
    const clientId = input.clientId.trim();
    if (clientId.length === 0 || clientId.length > OAUTH_CLIENT_ID_MAX_LENGTH) {
      throw new IdentityInvalidError('clientId is invalid');
    }
    assertRedirectUri(input.redirectUri);
    const { now, ...settings } = input;
    return new OAuthProviderSettings({ ...settings, clientId, updatedAt: now });
  }

  static restore(state: OAuthProviderState): OAuthProviderSettings {
    return new OAuthProviderSettings({ ...state });
  }

  get provider(): OAuthProviderName {
    return this.state.provider;
  }

  get enabled(): boolean {
    return this.state.enabled;
  }

  get encryptedClientSecret(): string {
    return this.state.encryptedClientSecret;
  }

  toState(): OAuthProviderState {
    return { ...this.state };
  }
}
