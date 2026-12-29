import { toOpenApiSchema, pageInfoSchema } from '@pilo/http';
import { ID_PATTERN } from '@pilo/ids';
import { ACCOUNT_LIST_LIMITS, ACCOUNT_STATUSES } from '../../application/identity.constants.js';
import { z } from 'zod';
import {
  ACCESS_LEVELS,
  EARLY_ACCESS_STATUSES,
  AUTHENTICATION_METHODS,
  DEFAULT_SESSION_LIFETIMES,
  SESSION_EXTEND_AFTER_MAX_HOURS,
  SESSION_LIFETIME_MAX_DAYS,
  ID_PREFIXES,
  AVATAR_URL_MAX_LENGTH,
  EMAIL_MAX_LENGTH,
  FIRST_NAME_MAX_LENGTH,
  LOCALE_PATTERN,
  OAUTH_CLIENT_ID_MAX_LENGTH,
  OAUTH_CLIENT_SECRET_MAX_LENGTH,
  OAUTH_CODE_MAX_LENGTH,
  APPLE_ID_PATTERN,
  APPLE_PRIVATE_KEY_MAX_LENGTH,
  MICROSOFT_TENANT_PATTERN,
  OAUTH_DISPLAY_NAME_MAX_LENGTH,
  OAUTH_MAX_SCOPES,
  OAUTH_PROVIDER_ID_PATTERN,
  OAUTH_PROVIDER_TYPES,
  OAUTH_SCOPE_PATTERN,
  OAUTH_STATE_PATTERN,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_RESET_TOKEN_PATTERN,
  RECOVERY_CODE_PATTERN,
  TWO_FACTOR_CODE_PATTERN,
  TWO_FACTOR_PENDING_TOKEN_PATTERN,
  URL_TEMPLATE_MAX_LENGTH,
  VERIFICATION_CODE_PATTERN,
} from '../../domain/identity.constants.js';
import {
  ACCOUNT_ID_EXAMPLE,
  OAUTH_REDIRECT_URI_EXAMPLE,
  PASSWORD_RESET_URL_TEMPLATE_EXAMPLE,
  RECOVERY_CODE_EXAMPLE,
  SESSION_ID_EXAMPLE,
} from './identity.constants.js';

const emailSchema = z.email().max(EMAIL_MAX_LENGTH).meta({ example: 'ada@example.com' });
const passwordSchema = z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH);
const localeSchema = z.string().regex(LOCALE_PATTERN).meta({ example: 'fr' });
const firstNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(FIRST_NAME_MAX_LENGTH)
  .meta({ example: 'Ada' });

export const emailCheckSchema = z.strictObject({ email: emailSchema });
export const signUpSchema = z.strictObject({
  email: emailSchema,
  password: passwordSchema,
  firstName: firstNameSchema,
  locale: localeSchema,
});
export const resendCodeSchema = z.strictObject({ email: emailSchema });
export const verifyCodeSchema = z.strictObject({
  email: emailSchema,
  code: z.string().regex(VERIFICATION_CODE_PATTERN).meta({ example: '482913' }),
});
export const signInSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
});
export const requestPasswordResetSchema = z.strictObject({ email: emailSchema });
const resetTokenSchema = z
  .string()
  .regex(PASSWORD_RESET_TOKEN_PATTERN)
  .meta({ description: 'Token taken from the reset link.' });
export const inspectPasswordResetSchema = z.strictObject({ token: resetTokenSchema });
export const completePasswordResetSchema = z.strictObject({
  token: resetTokenSchema,
  newPassword: passwordSchema,
});
export const passwordResetInspectionResponseSchema = z.object({
  email: z.string(),
  expiresAt: z.iso.datetime(),
});

export const oauthProviderParamSchema = z
  .string()
  .regex(OAUTH_PROVIDER_ID_PATTERN)
  .meta({ description: 'Built-in provider name or OIDC provider id.', example: 'github' });
export const startOAuthSchema = z.strictObject({
  locale: localeSchema.optional().meta({ description: 'Locale of the account if it is created.' }),
});
export const oauthStartResponseSchema = z.object({
  url: z.string().meta({ description: 'Provider authorization URL: redirect the browser there.' }),
  state: z.string().meta({
    description:
      'Bind it to the browser (e.g. in a cookie), check it on the callback and send it back.',
  }),
});
export const completeOAuthSchema = z
  .strictObject({
    state: z.string().regex(OAUTH_STATE_PATTERN),
    code: z.string().min(1).max(OAUTH_CODE_MAX_LENGTH).optional(),
    error: z.string().max(OAUTH_CODE_MAX_LENGTH).optional().meta({
      description: 'The `error` the provider put on the callback (e.g. `access_denied`).',
    }),
    user: z.string().max(OAUTH_CODE_MAX_LENGTH).optional().meta({
      description: 'Apple only: the `user` JSON posted on the first sign-in (carries the name).',
    }),
  })
  .refine((body) => body.code !== undefined || body.error !== undefined, {
    message: 'code or error is required',
  });

export const updateProfileSchema = z
  .strictObject({
    firstName: firstNameSchema.optional(),
    avatarUrl: z.url().max(AVATAR_URL_MAX_LENGTH).nullable().optional().meta({
      description:
        'The application’s own https address (Pilo never fetches it), or null to remove the photo. Replaces a photo the person uploaded (PUT /v1/me/avatar).',
    }),
    locale: localeSchema.optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: 'at least one field is required' });

const currentPasswordSchema = z
  .string()
  .min(1)
  .max(PASSWORD_MAX_LENGTH)
  .meta({ description: 'The password the person signs in with today.' });
export const changePasswordSchema = z.strictObject({
  currentPassword: currentPasswordSchema,
  newPassword: passwordSchema,
});

export const deleteMyAccountSchema = z.strictObject({ currentPassword: currentPasswordSchema });
export const startEmailChangeSchema = z.strictObject({
  email: emailSchema.meta({ description: 'The new address.', example: 'ada@new.example.com' }),
  currentPassword: currentPasswordSchema,
});
export const verifyEmailChangeSchema = z.strictObject({
  code: z.string().regex(VERIFICATION_CODE_PATTERN).meta({ example: '482913' }),
});

// Linking or unlinking a provider (#424): the password is asked of the accounts that have one.
const signInMethodChangeSchema = z.strictObject({
  currentPassword: currentPasswordSchema.optional().meta({
    description:
      'The password the person signs in with today: required when the account has one, ignored otherwise.',
  }),
});
export const startProviderLinkSchema = signInMethodChangeSchema;
export const unlinkProviderSchema = signInMethodChangeSchema;

// Two-factor authentication (#432).
const twoFactorCodeSchema = z.string().regex(TWO_FACTOR_CODE_PATTERN).meta({
  description: 'The 6-digit code the authenticator application shows now.',
  example: '482913',
});
const recoveryCodeSchema = z.string().trim().regex(RECOVERY_CODE_PATTERN).meta({
  description: 'One of the account’s recovery codes, with or without its hyphen: spent by its use.',
  example: RECOVERY_CODE_EXAMPLE,
});
// A code of the authenticator application or a recovery code: one, not both.
const oneSecondFactor = (body: { code?: string | undefined; recoveryCode?: string | undefined }) =>
  (body.code === undefined) !== (body.recoveryCode === undefined);
const ONE_SECOND_FACTOR_MESSAGE = 'exactly one of code and recoveryCode is required';
// The password is asked of the accounts that have one; the others need a recent sign-in (#32).
const twoFactorCurrentPasswordSchema = currentPasswordSchema.optional().meta({
  description:
    'The password the person signs in with today: required when the account has one (`CURRENT_PASSWORD_REQUIRED`), ignored otherwise.',
});
export const startTwoFactorSetupSchema = z.strictObject({
  currentPassword: twoFactorCurrentPasswordSchema,
});
export const enableTwoFactorSchema = z.strictObject({ code: twoFactorCodeSchema });
export const regenerateRecoveryCodesSchema = z.strictObject({
  currentPassword: twoFactorCurrentPasswordSchema,
});
export const disableTwoFactorSchema = z
  .strictObject({
    currentPassword: twoFactorCurrentPasswordSchema,
    code: twoFactorCodeSchema.optional(),
    recoveryCode: recoveryCodeSchema.optional(),
  })
  .refine(oneSecondFactor, { message: ONE_SECOND_FACTOR_MESSAGE });
export const completeTwoFactorSchema = z
  .strictObject({
    pendingToken: z.string().regex(TWO_FACTOR_PENDING_TOKEN_PATTERN).meta({
      description:
        '`details.pendingToken` of the `TWO_FACTOR_REQUIRED` answer of the sign-in. Never logged by Pilo.',
    }),
    code: twoFactorCodeSchema.optional(),
    recoveryCode: recoveryCodeSchema.optional(),
  })
  .refine(oneSecondFactor, { message: ONE_SECOND_FACTOR_MESSAGE });
export const twoFactorSetupResponseSchema = z
  .object({
    secret: z.string().meta({
      description:
        'The secret to type into an authenticator application when it cannot read a QR code (base32). Shown now only.',
      example: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP',
    }),
    otpauthUrl: z.string().meta({
      description:
        'The `otpauth://` URL an authenticator application reads: draw it as a QR code on your side. It holds the secret: never log it, never send it to a third party.',
    }),
  })
  .meta({ id: 'TwoFactorSetup' });
export const recoveryCodesResponseSchema = z
  .object({
    recoveryCodes: z.array(z.string()).meta({
      description:
        'Ten codes, each used once in place of a code of the authenticator application. Shown now only: Pilo keeps their hashes.',
      example: [RECOVERY_CODE_EXAMPLE],
    }),
  })
  .meta({ id: 'RecoveryCodes' });

const linkedProviderSchema = z
  .object({
    provider: z
      .string()
      .meta({ description: 'Built-in provider name or OIDC provider id.', example: 'github' }),
    email: z.string().nullable().meta({
      description:
        'The address the provider gave for this identity, which may differ from the account’s; null when the identity was linked before Pilo kept it, until it signs in again.',
      example: 'ada@example.com',
    }),
    linkedAt: z.iso.datetime(),
  })
  .meta({ id: 'LinkedProvider' });
export const signInMethodsResponseSchema = z
  .object({
    password: z.boolean().meta({ description: 'Whether the account has a password.' }),
    providers: z
      .array(linkedProviderSchema)
      .meta({ description: 'The provider identities linked to the account, oldest first.' }),
  })
  .meta({ id: 'SignInMethods' });

export const accountResponseSchema = z.object({
  id: z.string().meta({ example: ACCOUNT_ID_EXAMPLE }),
  email: z.string(),
  emailVerified: z.boolean(),
  pendingEmail: z.string().nullable().meta({
    description:
      'The address a pending email change asks for, until its code is verified or the change is cancelled; null otherwise. The account signs in with `email` meanwhile.',
  }),
  firstName: z.string(),
  avatarUrl: z.string().nullable().meta({
    description:
      'The person’s photo: an https address (the application’s, or a sign-in provider’s), or for an uploaded photo a path of this API (`/v1/account-avatars/avt_…`), to resolve against the API’s address. Public, needs no credential, changes at each upload.',
  }),
  locale: z.string(),
  access: z.enum(ACCESS_LEVELS),
  twoFactor: z.boolean().meta({
    description:
      'Whether two-factor authentication is on: every sign-in of the account then needs a second step.',
  }),
  earlyAccess: z.enum(EARLY_ACCESS_STATUSES).nullable().optional().meta({
    description:
      'Where the account’s address stands in early access: `invited` (an admin invited its request), `pending` (a request not invited yet), `declined` (an admin turned it down; it may still be invited later), null without a request or while the address is not verified. Read again at each call. Only on the sign-in responses and `GET /v1/auth/session`; absent elsewhere.',
    example: 'invited',
  }),
  createdAt: z.iso.datetime(),
});
// The account as the runtime API names it; the admin's account extends the fields above.
const accountSchema = accountResponseSchema.meta({ id: 'Account' });

const sessionTokenSchema = z
  .object({
    token: z.string().meta({
      description: 'Session token: send it back in `X-Session-Token`. Never logged by Pilo.',
    }),
    expiresAt: z.iso.datetime(),
  })
  .meta({ id: 'SessionToken' });

export const signedInResponseSchema = z
  .object({ session: sessionTokenSchema, account: accountSchema })
  .meta({ id: 'Authenticated' });

// A sign-in completed by its second step (#432).
export const secondStepSignedInResponseSchema = z
  .object({
    session: sessionTokenSchema,
    account: accountSchema,
    recoveryCodesRemaining: z.number().int().nullable().meta({
      description:
        'How many recovery codes the account has left when one was just used; null when a code of the authenticator application was used.',
      example: null,
    }),
  })
  .meta({ id: 'TwoFactorAuthenticated' });

const sessionSchema = z
  .object({
    id: z.string().meta({ example: SESSION_ID_EXAMPLE }),
    expiresAt: z.iso.datetime().meta({
      description:
        'When the session ends if it is not used again. Use pushes it further, within the lifetimes of the identity settings.',
    }),
    authenticatedAt: z.iso.datetime().meta({
      description:
        'When the person proved who they are to open this session. A session opened before Pilo recorded it gives its creation.',
    }),
    recent: z.boolean().meta({
      description:
        '`authenticatedAt` is less than 10 minutes old: an account without a password can change its two-factor authentication with this session. Otherwise those changes answer `REAUTHENTICATION_REQUIRED` and the person signs in again.',
    }),
    methods: z.array(z.enum(AUTHENTICATION_METHODS)).meta({
      description:
        'How, in RFC 8176 values: `pwd` password, `otp` code (authenticator application or emailed), `hwk` passkey, `fed` provider, `rec` recovery code. Empty for a session opened before Pilo recorded it.',
      example: ['pwd', 'otp'],
    }),
    twoFactorAt: z.iso.datetime().nullable().meta({
      description:
        'When a second factor was proven for this session (at sign-in, or by turning two-factor on in it); null without one.',
    }),
    mfa: z.boolean().meta({ description: '`twoFactorAt` is not null.' }),
    amr: z.array(z.string()).meta({
      description: '`methods`, plus `mfa` when two factors were proven (RFC 8176).',
      example: ['pwd', 'otp', 'mfa'],
    }),
  })
  .meta({ id: 'Session' });

export const currentSessionResponseSchema = z.object({
  session: sessionSchema,
  account: accountSchema,
});

const mySessionSchema = z
  .object({
    id: z.string().meta({ example: SESSION_ID_EXAMPLE }),
    current: z.boolean().meta({ description: 'The session of this request.' }),
    createdAt: z.iso.datetime(),
    lastActiveAt: z.iso.datetime().meta({
      description:
        "Its last use, known to the identity settings' `sessions.extendAfterHours` (24 hours by default).",
    }),
    expiresAt: z.iso.datetime().meta({
      description: 'When it ends if it is not used again, under the current lifetimes.',
    }),
    mfa: z.boolean().meta({ description: 'A second factor was proven for it.' }),
    approximateAddress: z.string().nullable().meta({
      description:
        'The network of the visitor address forwarded when it opened (/24 for IPv4, /48 for IPv6); never the address. null when none was forwarded.',
      example: '203.0.113.0/24',
    }),
    device: z
      .object({
        browser: z.string().nullable().meta({ example: 'Firefox' }),
        os: z.string().nullable().meta({ example: 'macOS' }),
      })
      .meta({
        description:
          'Read from the `X-Client-User-Agent` forwarded when it opened; null where it names nothing known.',
      }),
  })
  .meta({ id: 'MySession' });

export const mySessionsResponseSchema = z.object({ sessions: z.array(mySessionSchema) });

export const emailCheckResponseSchema = z.object({
  exists: z.boolean(),
  emailVerified: z.boolean(),
  methods: z
    .array(z.string())
    .meta({ description: '`password` and/or OAuth provider ids.', example: ['password'] }),
});

export const codeSentResponseSchema = z
  .object({
    email: z.string(),
    retryAfter: z
      .number()
      .int()
      .meta({ description: 'Seconds before another code can be requested.', example: 60 }),
  })
  .meta({ id: 'CodeSent' });

// Admin API.

const sessionLifetimesSchema = z
  .strictObject({
    idleDays: z.number().int().min(1).max(SESSION_LIFETIME_MAX_DAYS).meta({
      description: 'A session not used for this long ends.',
      example: DEFAULT_SESSION_LIFETIMES.idleDays,
    }),
    maxDays: z.number().int().min(1).max(SESSION_LIFETIME_MAX_DAYS).nullable().meta({
      description:
        'A session ends this long after it opened, used or not; at least `idleDays`. null: no such limit.',
      example: DEFAULT_SESSION_LIFETIMES.maxDays,
    }),
    extendAfterHours: z.number().int().min(1).max(SESSION_EXTEND_AFTER_MAX_HOURS).meta({
      description:
        "How often use pushes a session's end further; below `idleDays`. The last activity of a session is known to this much.",
      example: DEFAULT_SESSION_LIFETIMES.extendAfterHours,
    }),
  })
  .meta({ id: 'SessionLifetimes' });

export const identitySettingsSchema = z.strictObject({
  signUpAccess: z.enum(ACCESS_LEVELS).meta({ description: 'Access given to new accounts.' }),
  sessions: sessionLifetimesSchema.optional().meta({
    description:
      'Session lifetimes; omitted keeps the current ones. They apply to the open sessions at their next request: lowering them ends the sessions already past them.',
  }),
  passwordResetUrlTemplate: z.string().max(URL_TEMPLATE_MAX_LENGTH).nullable().optional().meta({
    description:
      'Where reset links point to: absolute http(s) URL containing `{token}` once. null disables password reset; omitted keeps the current value.',
    example: PASSWORD_RESET_URL_TEMPLATE_EXAMPLE,
  }),
});
export const identitySettingsResponseSchema = z.object({
  signUpAccess: z.enum(ACCESS_LEVELS),
  passwordResetUrlTemplate: z.string().nullable(),
  sessions: sessionLifetimesSchema,
  updatedAt: z.iso.datetime().nullable(),
});
const providerBase = {
  displayName: z.string().trim().min(1).max(OAUTH_DISPLAY_NAME_MAX_LENGTH).optional(),
  clientId: z.string().trim().min(1).max(OAUTH_CLIENT_ID_MAX_LENGTH),
  redirectUri: z.url().meta({
    description: 'Callback page of the front registered at the provider.',
    example: OAUTH_REDIRECT_URI_EXAMPLE,
  }),
  enabled: z.boolean(),
};
const clientSecretSchema = z
  .string()
  .min(1)
  .max(OAUTH_CLIENT_SECRET_MAX_LENGTH)
  .optional()
  .meta({ description: 'Write-only. Required the first time; omitted keeps the stored secret.' });

export const configureOAuthProviderSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.enum(['google', 'github', 'linkedin', 'discord', 'slack']),
    ...providerBase,
    clientSecret: clientSecretSchema,
  }),
  z.strictObject({
    type: z.literal('microsoft'),
    ...providerBase,
    clientSecret: clientSecretSchema,
    tenantId: z
      .string()
      .regex(MICROSOFT_TENANT_PATTERN)
      .optional()
      .meta({ description: 'Entra ID tenant (default `common`).' }),
  }),
  z.strictObject({
    type: z.literal('gitlab'),
    ...providerBase,
    clientSecret: clientSecretSchema,
    issuer: z
      .url()
      .optional()
      .meta({ description: 'Self-hosted GitLab URL (default gitlab.com).' }),
  }),
  z.strictObject({
    type: z.literal('apple'),
    ...providerBase,
    teamId: z.string().regex(APPLE_ID_PATTERN),
    keyId: z.string().regex(APPLE_ID_PATTERN),
    privateKey: z
      .string()
      .min(1)
      .max(APPLE_PRIVATE_KEY_MAX_LENGTH)
      .optional()
      .meta({ description: 'Write-only .p8 key (PEM): Pilo signs the client secret with it.' }),
  }),
  z.strictObject({
    type: z.literal('oidc'),
    ...providerBase,
    displayName: z.string().trim().min(1).max(OAUTH_DISPLAY_NAME_MAX_LENGTH),
    clientSecret: clientSecretSchema,
    discoveryUrl: z
      .url()
      .meta({ example: 'https://acme.okta.com/.well-known/openid-configuration' }),
    scopes: z.array(z.string().regex(OAUTH_SCOPE_PATTERN)).min(1).max(OAUTH_MAX_SCOPES).optional(),
  }),
]);

export const oauthProviderResponseSchema = z.object({
  provider: z.string(),
  type: z.enum(OAUTH_PROVIDER_TYPES),
  displayName: z.string(),
  clientId: z.string(),
  clientSecretSet: z.boolean().meta({ description: 'Secrets are never returned.' }),
  privateKeySet: z.boolean(),
  redirectUri: z.string(),
  enabled: z.boolean(),
  options: z.object({
    tenantId: z.string().optional(),
    issuer: z.string().optional(),
    discoveryUrl: z.string().optional(),
    scopes: z.array(z.string()).optional(),
    teamId: z.string().optional(),
    keyId: z.string().optional(),
  }),
  updatedAt: z.iso.datetime(),
});
const signInProviderSchema = z
  .object({ provider: z.string(), type: z.enum(OAUTH_PROVIDER_TYPES), displayName: z.string() })
  .meta({ id: 'OAuthProvider' });
export const signInProviderListResponseSchema = z.object({
  items: z.array(signInProviderSchema),
  pageInfo: pageInfoSchema,
});
export const oauthProviderListResponseSchema = z.object({
  items: z.array(oauthProviderResponseSchema),
});

export const accountListQuerySchema = z.strictObject({
  q: z.string().trim().min(1).max(EMAIL_MAX_LENGTH).optional().meta({
    description: 'The start of an email address.',
    example: 'ada@',
  }),
  email: emailSchema.optional().meta({
    deprecated: true,
    description: 'Deprecated: an exact address; use `q`.',
  }),
  access: z.enum(ACCESS_LEVELS).optional(),
  status: z.enum(ACCOUNT_STATUSES).optional().meta({
    description: 'ACTIVE: not suspended; SUSPENDED: suspended by an admin.',
  }),
  cursor: z
    .string()
    .refine(
      (id) => id.startsWith(`${ID_PREFIXES.user}_`) && ID_PATTERN.test(id),
      'Expected an account id.',
    )
    .optional()
    .meta({ description: '`pageInfo.nextCursor` of the previous page.' }),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(ACCOUNT_LIST_LIMITS.max)
    .optional()
    .meta({ description: `Default ${ACCOUNT_LIST_LIMITS.default}.` }),
});
export const adminAccountResponseSchema = accountResponseSchema.extend({
  emailVerifiedAt: z.iso
    .datetime()
    .nullable()
    .meta({ description: 'When the address became verified; null before, or if unknown.' }),
  lastSignedInAt: z.iso.datetime().nullable(),
  suspendedAt: z.iso
    .datetime()
    .nullable()
    .meta({ description: 'Suspended by an admin: no sign-in until reinstated.' }),
  signInMethods: z
    .array(z.string())
    .meta({ description: '`password` or an OAuth provider id.', example: ['password', 'google'] }),
});
export const accountListResponseSchema = z.object({
  items: z.array(adminAccountResponseSchema),
  pageInfo: z.object({
    nextCursor: z
      .string()
      .nullable()
      .meta({ description: 'Pass as `cursor` for the next page; null on the last page.' }),
  }),
});
export const changeAccessSchema = z.strictObject({ access: z.enum(ACCESS_LEVELS) });

export const EMAIL_CHECK_OPENAPI = toOpenApiSchema(emailCheckSchema, 'input');
export const SIGN_UP_OPENAPI = toOpenApiSchema(signUpSchema, 'input');
export const RESEND_CODE_OPENAPI = toOpenApiSchema(resendCodeSchema, 'input');
export const VERIFY_CODE_OPENAPI = toOpenApiSchema(verifyCodeSchema, 'input');
export const SIGN_IN_OPENAPI = toOpenApiSchema(signInSchema, 'input');
export const UPDATE_PROFILE_OPENAPI = toOpenApiSchema(updateProfileSchema, 'input');
export const CHANGE_PASSWORD_OPENAPI = toOpenApiSchema(changePasswordSchema, 'input');
export const DELETE_MY_ACCOUNT_OPENAPI = toOpenApiSchema(deleteMyAccountSchema, 'input');
export const START_PROVIDER_LINK_OPENAPI = toOpenApiSchema(startProviderLinkSchema, 'input');
export const UNLINK_PROVIDER_OPENAPI = toOpenApiSchema(unlinkProviderSchema, 'input');
export const SIGN_IN_METHODS_RESPONSE_OPENAPI = toOpenApiSchema(signInMethodsResponseSchema);
export const START_TWO_FACTOR_SETUP_OPENAPI = toOpenApiSchema(startTwoFactorSetupSchema, 'input');
export const ENABLE_TWO_FACTOR_OPENAPI = toOpenApiSchema(enableTwoFactorSchema, 'input');
export const REGENERATE_RECOVERY_CODES_OPENAPI = toOpenApiSchema(
  regenerateRecoveryCodesSchema,
  'input',
);
export const DISABLE_TWO_FACTOR_OPENAPI = toOpenApiSchema(disableTwoFactorSchema, 'input');
export const COMPLETE_TWO_FACTOR_OPENAPI = toOpenApiSchema(completeTwoFactorSchema, 'input');
export const TWO_FACTOR_SETUP_RESPONSE_OPENAPI = toOpenApiSchema(twoFactorSetupResponseSchema);
export const RECOVERY_CODES_RESPONSE_OPENAPI = toOpenApiSchema(recoveryCodesResponseSchema);
export const SECOND_STEP_SIGNED_IN_RESPONSE_OPENAPI = toOpenApiSchema(
  secondStepSignedInResponseSchema,
);
export const START_EMAIL_CHANGE_OPENAPI = toOpenApiSchema(startEmailChangeSchema, 'input');
export const VERIFY_EMAIL_CHANGE_OPENAPI = toOpenApiSchema(verifyEmailChangeSchema, 'input');
export const REQUEST_PASSWORD_RESET_OPENAPI = toOpenApiSchema(requestPasswordResetSchema, 'input');
export const INSPECT_PASSWORD_RESET_OPENAPI = toOpenApiSchema(inspectPasswordResetSchema, 'input');
export const COMPLETE_PASSWORD_RESET_OPENAPI = toOpenApiSchema(
  completePasswordResetSchema,
  'input',
);
export const PASSWORD_RESET_INSPECTION_RESPONSE_OPENAPI = toOpenApiSchema(
  passwordResetInspectionResponseSchema,
);
export const ACCOUNT_RESPONSE_OPENAPI = toOpenApiSchema(accountSchema);
export const SIGNED_IN_RESPONSE_OPENAPI = toOpenApiSchema(signedInResponseSchema);
export const CURRENT_SESSION_RESPONSE_OPENAPI = toOpenApiSchema(currentSessionResponseSchema);
export const MY_SESSIONS_RESPONSE_OPENAPI = toOpenApiSchema(mySessionsResponseSchema);
export const EMAIL_CHECK_RESPONSE_OPENAPI = toOpenApiSchema(emailCheckResponseSchema);
export const CODE_SENT_RESPONSE_OPENAPI = toOpenApiSchema(codeSentResponseSchema);
export const IDENTITY_SETTINGS_OPENAPI = toOpenApiSchema(identitySettingsSchema, 'input');
export const IDENTITY_SETTINGS_RESPONSE_OPENAPI = toOpenApiSchema(identitySettingsResponseSchema);
export const ADMIN_ACCOUNT_RESPONSE_OPENAPI = toOpenApiSchema(adminAccountResponseSchema);
export const ACCOUNT_LIST_RESPONSE_OPENAPI = toOpenApiSchema(accountListResponseSchema);
export const CHANGE_ACCESS_OPENAPI = toOpenApiSchema(changeAccessSchema, 'input');
export const START_OAUTH_OPENAPI = toOpenApiSchema(startOAuthSchema, 'input');
export const OAUTH_START_RESPONSE_OPENAPI = toOpenApiSchema(oauthStartResponseSchema);
export const COMPLETE_OAUTH_OPENAPI = toOpenApiSchema(completeOAuthSchema, 'input');
export const CONFIGURE_OAUTH_PROVIDER_OPENAPI = toOpenApiSchema(
  configureOAuthProviderSchema,
  'input',
);
export const OAUTH_PROVIDER_RESPONSE_OPENAPI = toOpenApiSchema(oauthProviderResponseSchema);
export const OAUTH_PROVIDER_LIST_RESPONSE_OPENAPI = toOpenApiSchema(
  oauthProviderListResponseSchema,
);
export const SIGN_IN_PROVIDER_LIST_RESPONSE_OPENAPI = toOpenApiSchema(
  signInProviderListResponseSchema,
);

// The body of an avatar upload: the image itself (ADR-027).
export const AVATAR_UPLOAD_OPENAPI = {
  type: 'string',
  format: 'binary',
  description: 'The image: PNG, JPEG or WebP, 256 KB at most.',
} as const;
