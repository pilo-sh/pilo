export const ORGANIZATIONS_ERROR_CODES = {
  invalidRequest: 'INVALID_REQUEST',
  logoFormatUnsupported: 'LOGO_FORMAT_UNSUPPORTED',
  logoNotFound: 'LOGO_NOT_FOUND',
  payloadTooLarge: 'PAYLOAD_TOO_LARGE',
  sessionInvalid: 'SESSION_INVALID',
  accessPending: 'ACCESS_PENDING',
  organizationNotFound: 'ORGANIZATION_NOT_FOUND',
  accountNotFound: 'ACCOUNT_NOT_FOUND',
  forbidden: 'FORBIDDEN',
  ownerRequired: 'OWNER_REQUIRED',
  lastOwner: 'LAST_OWNER',
  membershipNotFound: 'MEMBERSHIP_NOT_FOUND',
  roleNotFound: 'ROLE_NOT_FOUND',
  roleProtected: 'ROLE_PROTECTED',
  roleInUse: 'ROLE_IN_USE',
  roleNameTaken: 'ROLE_NAME_TAKEN',
  alreadyMember: 'ALREADY_MEMBER',
  invitationNotFound: 'INVITATION_NOT_FOUND',
  invitationNotPending: 'INVITATION_NOT_PENDING',
  invitationEmailMismatch: 'INVITATION_EMAIL_MISMATCH',
  emailNotVerified: 'EMAIL_NOT_VERIFIED',
  invitationsNotConfigured: 'INVITATIONS_NOT_CONFIGURED',
  accessRequestNotFound: 'ACCESS_REQUEST_NOT_FOUND',
  accessRequestNotPending: 'ACCESS_REQUEST_NOT_PENDING',
  accessRequestsNotConfigured: 'ACCESS_REQUESTS_NOT_CONFIGURED',
  conversionRequired: 'ORGANIZATION_CONVERSION_REQUIRED',
  alreadyTeam: 'ORGANIZATION_ALREADY_TEAM',
  personalOrganizationExists: 'PERSONAL_ORGANIZATION_EXISTS',
  organizationKindDisabled: 'ORGANIZATION_KIND_DISABLED',
} as const;

export const ORGANIZATION_ID_EXAMPLE = 'org_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const MEMBERSHIP_ID_EXAMPLE = 'mem_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const ROLE_ID_EXAMPLE = 'rol_builtin_member';
export const ACCOUNT_ID_EXAMPLE = 'usr_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const PERMISSION_EXAMPLES = ['projects.create', 'project.view', 'studio:apps.publish'];
// Loose shape check: the domain validates permissions against the catalog of the role's scope.
export const PERMISSION_PATTERN = /^[a-z][a-z0-9._:-]{0,95}$/;
export const INVITATION_ID_EXAMPLE = 'inv_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const ACCESS_REQUEST_ID_EXAMPLE = 'acr_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const INVITATION_TOKEN_EXAMPLE = 'n3Jv0d7oQ2xk9Yt1Rr4c8Wm6Zs5Lp0Aa2Bb3Cc4Dd5E';
export const INVITATION_URL_TEMPLATE_EXAMPLE = 'https://app.example.com/invitations?token={token}';
export const ACCESS_REQUEST_URL_TEMPLATE_EXAMPLE =
  'https://app.example.com/organizations/{organizationId}/access-requests/{requestId}';
export const INVITATION_TOKEN_MAX_LENGTH = 200;
export const ACTIVITY_ID_EXAMPLE = 'act_01jbz3k6w0q8m2v4t6y8a0c2e4';
// `categories`: activity categories separated by commas (ADR-021 § 3).
export const ACTIVITY_CATEGORY_LIST_PATTERN = /^[a-z]+(,[a-z]+)*$/;

export const ORGANIZATION_LOGO_ID_EXAMPLE = 'olg_0123456789abcdefghjkmnpqrstvwxyz012345';

// How a logo is served (ADR-026 § 3): never sniffed, never run, embeddable anywhere, cached for
// good since an address never changes content.
export const LOGO_RESPONSE_HEADERS = {
  contentTypeOptions: 'nosniff',
  contentSecurityPolicy: "default-src 'none'; sandbox",
  crossOriginResourcePolicy: 'cross-origin',
  cacheControl: 'public, max-age=31536000, immutable',
} as const;
