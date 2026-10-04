import {
  APPLE_ID_PATTERN,
  BUILT_IN_OAUTH_PROVIDERS,
  DEFAULT_OIDC_SCOPES,
  MICROSOFT_TENANT_PATTERN,
  OAUTH_CLIENT_ID_MAX_LENGTH,
  OAUTH_DISPLAY_NAME_MAX_LENGTH,
  OAUTH_MAX_SCOPES,
  OAUTH_PROVIDER_ID_PATTERN,
  OAUTH_SCOPE_PATTERN,
  OIDC_PROVIDER_TYPE,
  PASSWORD_SIGN_IN_METHOD,
  URL_TEMPLATE_MAX_LENGTH,
  URL_TEMPLATE_PROTOCOLS,
} from './identity.constants.js';
import type {
  ConfigureOAuthProviderSettings,
  OAuthProviderOptions,
  OAuthProviderState,
} from './identity.types.js';
import { IdentityInvalidError } from './errors.js';

function assertUrl(value: string, field: string, protocols: string[]): void {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new IdentityInvalidError(`${field} must be an absolute URL`);
  }
  if (!protocols.includes(url.protocol) || value.length > URL_TEMPLATE_MAX_LENGTH) {
    throw new IdentityInvalidError(`${field} must be an ${protocols.join(' or ')} URL`);
  }
}

function assertProviderId(input: ConfigureOAuthProviderSettings): void {
  const builtIn = (BUILT_IN_OAUTH_PROVIDERS as readonly string[]).includes(input.provider);
  if (input.type === OIDC_PROVIDER_TYPE) {
    if (
      !OAUTH_PROVIDER_ID_PATTERN.test(input.provider) ||
      builtIn ||
      input.provider === PASSWORD_SIGN_IN_METHOD
    ) {
      throw new IdentityInvalidError(
        'An OIDC provider id must be a lowercase slug different from built-in providers',
      );
    }
  } else if (input.provider !== input.type) {
    throw new IdentityInvalidError(`The id of a built-in provider is its type (${input.type})`);
  }
}

// Only the options of the provider type are kept; the required ones must be there.
function optionsFor(input: ConfigureOAuthProviderSettings): OAuthProviderOptions {
  const { options } = input;
  switch (input.type) {
    case 'microsoft':
      if (options.tenantId !== undefined && !MICROSOFT_TENANT_PATTERN.test(options.tenantId)) {
        throw new IdentityInvalidError('tenantId is invalid');
      }
      return options.tenantId === undefined ? {} : { tenantId: options.tenantId };
    case 'gitlab':
      if (options.issuer !== undefined) {
        assertUrl(options.issuer, 'issuer', ['https:']);
      }
      return options.issuer === undefined ? {} : { issuer: options.issuer };
    case 'apple':
      if (!options.teamId || !APPLE_ID_PATTERN.test(options.teamId)) {
        throw new IdentityInvalidError('teamId must be the 10-character Apple team id');
      }
      if (!options.keyId || !APPLE_ID_PATTERN.test(options.keyId)) {
        throw new IdentityInvalidError('keyId must be the 10-character Apple key id');
      }
      if (!input.encryptedPrivateKey) {
        throw new IdentityInvalidError('privateKey is required for Apple');
      }
      return { teamId: options.teamId, keyId: options.keyId };
    case OIDC_PROVIDER_TYPE: {
      if (!options.discoveryUrl) {
        throw new IdentityInvalidError('discoveryUrl is required for an OIDC provider');
      }
      assertUrl(options.discoveryUrl, 'discoveryUrl', ['https:']);
      const scopes = options.scopes ?? DEFAULT_OIDC_SCOPES;
      if (
        scopes.length === 0 ||
        scopes.length > OAUTH_MAX_SCOPES ||
        !scopes.every((scope) => OAUTH_SCOPE_PATTERN.test(scope))
      ) {
        throw new IdentityInvalidError('scopes are invalid');
      }
      return { discoveryUrl: options.discoveryUrl, scopes };
    }
    default:
      return {};
  }
}

// OAuth client registered by the instance at a provider, managed through the admin API.
export class OAuthProviderSettings {
  private constructor(private readonly state: OAuthProviderState) {}

  static configure(input: ConfigureOAuthProviderSettings): OAuthProviderSettings {
    assertProviderId(input);
    const clientId = input.clientId.trim();
    if (clientId.length === 0 || clientId.length > OAUTH_CLIENT_ID_MAX_LENGTH) {
      throw new IdentityInvalidError('clientId is invalid');
    }
    assertUrl(input.redirectUri, 'redirectUri', URL_TEMPLATE_PROTOCOLS);
    if (input.type !== 'apple' && !input.encryptedClientSecret) {
      throw new IdentityInvalidError('clientSecret is required');
    }
    const displayName =
      (input.displayName ?? '').trim() || (input.type === OIDC_PROVIDER_TYPE ? '' : input.type);
    if (displayName.length === 0 || displayName.length > OAUTH_DISPLAY_NAME_MAX_LENGTH) {
      throw new IdentityInvalidError(
        `displayName must contain between 1 and ${OAUTH_DISPLAY_NAME_MAX_LENGTH} characters`,
      );
    }
    return new OAuthProviderSettings({
      provider: input.provider,
      type: input.type,
      displayName,
      clientId,
      encryptedClientSecret: input.type === 'apple' ? null : input.encryptedClientSecret,
      encryptedPrivateKey: input.type === 'apple' ? input.encryptedPrivateKey : null,
      redirectUri: input.redirectUri,
      enabled: input.enabled,
      options: optionsFor(input),
      updatedAt: input.now,
    });
  }

  static restore(state: OAuthProviderState): OAuthProviderSettings {
    return new OAuthProviderSettings({ ...state, options: { ...state.options } });
  }

  get provider(): string {
    return this.state.provider;
  }

  get type(): OAuthProviderState['type'] {
    return this.state.type;
  }

  get enabled(): boolean {
    return this.state.enabled;
  }

  get encryptedClientSecret(): string | null {
    return this.state.encryptedClientSecret;
  }

  get encryptedPrivateKey(): string | null {
    return this.state.encryptedPrivateKey;
  }

  toState(): OAuthProviderState {
    return { ...this.state, options: { ...this.state.options } };
  }
}
