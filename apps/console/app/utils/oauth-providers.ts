import {
  APPLE_ID_PATTERN,
  APPLE_PRIVATE_KEY_MAX_LENGTH,
  DEFAULT_OIDC_SCOPES,
  MICROSOFT_TENANT_PATTERN,
  OIDC_MAX_SCOPES,
  OIDC_SCOPE_PATTERN,
  PROVIDER_CLIENT_ID_MAX_LENGTH,
  PROVIDER_FIELDS,
  PROVIDER_ID_PATTERN,
  PROVIDER_LABEL_MAX_LENGTH,
  PROVIDER_NAMES,
  PROVIDER_SECRET_MAX_LENGTH,
  PROVIDER_URL_MAX_LENGTH,
  RESERVED_PROVIDER_IDS,
} from '~/console.constants';
import type {
  OAuthProvider,
  OAuthProviderField,
  OAuthProviderForm,
  OAuthProviderInput,
  OAuthProviderType,
} from '~/console.types';

// A provider's sheet, filled from the stored provider, or empty for a new one: a built-in service
// is labelled with its name, an OIDC provider starts with the default scopes, and it is offered.
export function providerForm(type: OAuthProviderType, stored?: OAuthProvider): OAuthProviderForm {
  return {
    id: stored?.provider ?? '',
    displayName: stored?.displayName ?? (type === 'oidc' ? '' : PROVIDER_NAMES[type]),
    clientId: stored?.clientId ?? '',
    clientSecret: '',
    redirectUri: stored?.redirectUri ?? '',
    enabled: stored?.enabled ?? true,
    tenantId: stored?.options.tenantId ?? '',
    issuer: stored?.options.issuer ?? '',
    teamId: stored?.options.teamId ?? '',
    keyId: stored?.options.keyId ?? '',
    privateKey: '',
    discoveryUrl: stored?.options.discoveryUrl ?? '',
    scopes: [...(stored?.options.scopes ?? (type === 'oidc' ? DEFAULT_OIDC_SCOPES : []))],
  };
}

// The id the provider is saved under: a built-in service's is its type.
export function providerId(type: OAuthProviderType, form: OAuthProviderForm): string {
  return type === 'oidc' ? form.id.trim() : type;
}

function isUrl(value: string, protocols: readonly string[]): boolean {
  if (value.length > PROVIDER_URL_MAX_LENGTH) {
    return false;
  }
  try {
    return protocols.includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

function secretMissing(value: string, maxLength: number, stored: boolean): boolean {
  return value.length > maxLength || (!value && !stored);
}

// The fields the API would refuse, by its rules (libs/domains/identity, OAuthProviderSettings):
// the sheet marks them before sending. A stored secret is kept when its field is left empty.
export function providerProblems(
  type: OAuthProviderType,
  form: OAuthProviderForm,
  stored?: OAuthProvider,
): (keyof OAuthProviderForm)[] {
  const fields = PROVIDER_FIELDS[type];
  const id = providerId(type, form);
  const label = form.displayName.trim();
  const clientId = form.clientId.trim();
  const checks: [keyof OAuthProviderForm, boolean][] = [
    [
      'id',
      fields.includes('id') &&
        !stored &&
        (!PROVIDER_ID_PATTERN.test(id) || RESERVED_PROVIDER_IDS.includes(id)),
    ],
    [
      'displayName',
      label.length > PROVIDER_LABEL_MAX_LENGTH || (type === 'oidc' && label.length === 0),
    ],
    ['clientId', clientId.length === 0 || clientId.length > PROVIDER_CLIENT_ID_MAX_LENGTH],
    [
      'clientSecret',
      fields.includes('clientSecret') &&
        secretMissing(
          form.clientSecret,
          PROVIDER_SECRET_MAX_LENGTH,
          Boolean(stored?.clientSecretSet),
        ),
    ],
    ['redirectUri', !isUrl(form.redirectUri.trim(), ['https:', 'http:'])],
    [
      'tenantId',
      fields.includes('tenantId') &&
        form.tenantId.trim() !== '' &&
        !MICROSOFT_TENANT_PATTERN.test(form.tenantId.trim()),
    ],
    [
      'issuer',
      fields.includes('issuer') &&
        form.issuer.trim() !== '' &&
        !isUrl(form.issuer.trim(), ['https:']),
    ],
    [
      'teamId',
      fields.includes('teamId') && !APPLE_ID_PATTERN.test(form.teamId.trim().toUpperCase()),
    ],
    ['keyId', fields.includes('keyId') && !APPLE_ID_PATTERN.test(form.keyId.trim().toUpperCase())],
    [
      'privateKey',
      fields.includes('privateKey') &&
        secretMissing(
          form.privateKey.trim(),
          APPLE_PRIVATE_KEY_MAX_LENGTH,
          Boolean(stored?.privateKeySet),
        ),
    ],
    [
      'discoveryUrl',
      fields.includes('discoveryUrl') && !isUrl(form.discoveryUrl.trim(), ['https:']),
    ],
    [
      'scopes',
      fields.includes('scopes') &&
        (form.scopes.length === 0 ||
          form.scopes.length > OIDC_MAX_SCOPES ||
          !form.scopes.every((scope) => OIDC_SCOPE_PATTERN.test(scope))),
    ],
  ];
  return checks.filter(([, refused]) => refused).map(([field]) => field);
}

// The body the API takes for this type: only its fields, the optional ones when filled, and a
// secret only when typed (left out, the stored one stays).
export function providerInput(
  type: OAuthProviderType,
  form: OAuthProviderForm,
): OAuthProviderInput {
  const fields = PROVIDER_FIELDS[type];
  const filled = (field: OAuthProviderField, value: string) =>
    fields.includes(field) && value ? { [field]: value } : {};
  const label = form.displayName.trim();
  return {
    type,
    ...(label ? { displayName: label } : {}),
    clientId: form.clientId.trim(),
    redirectUri: form.redirectUri.trim(),
    enabled: form.enabled,
    ...filled('clientSecret', form.clientSecret),
    ...filled('tenantId', form.tenantId.trim()),
    ...filled('issuer', form.issuer.trim()),
    ...filled('teamId', form.teamId.trim().toUpperCase()),
    ...filled('keyId', form.keyId.trim().toUpperCase()),
    ...filled('privateKey', form.privateKey.trim()),
    ...filled('discoveryUrl', form.discoveryUrl.trim()),
    ...(fields.includes('scopes') ? { scopes: form.scopes } : {}),
  };
}
