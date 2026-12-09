import { and, eq, isNull, ne, sql } from 'drizzle-orm';
import { betterAuth } from 'better-auth';
import { getOAuthState } from 'better-auth/api';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { bearer } from 'better-auth/plugins/bearer';
import { emailOTP } from 'better-auth/plugins/email-otp';
import { genericOAuth } from 'better-auth/plugins/generic-oauth';
import type { Database } from '@pilo/database';
import {
  ATTEMPT_POLICIES,
  DEFAULT_LOCALE,
  LOCALE_PATTERN,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_RESET_TTL_SECONDS,
  VERIFICATION_CODE_LENGTH,
  VERIFICATION_CODE_TTL_SECONDS,
} from '../domain/identity.constants.js';
import {
  BETTER_AUTH_INTERNAL_BASE_URL,
  EMAIL_CHANGE_CODE_TYPE,
  PASSWORD_RESET_IDENTIFIER_PREFIX,
  SESSION_EXPIRES_IN_SECONDS,
  SESSION_UPDATE_AGE_SECONDS,
} from './identity.constants.js';
import { betterAuthLogger } from './better-auth-logger.js';
import { withHashedSessionTokens } from './hashed-session-tokens.js';
import { authAccounts, authSessions, authUsers, authVerifications } from './identity.schema.js';
import type { BetterAuthDependencies, OAuthProvidersConfiguration } from './identity.types.js';

// Locale of an account created through OAuth: the one given when the sign-in started.
async function oauthLocale(): Promise<string> {
  const state = (await getOAuthState()) as { locale?: unknown } | null;
  return typeof state?.locale === 'string' && LOCALE_PATTERN.test(state.locale)
    ? state.locale
    : DEFAULT_LOCALE;
}

// When an account's address became verified: kept from the first time (#216).
async function recordVerification(
  db: Database,
  user: { id: string; emailVerified?: boolean },
): Promise<void> {
  if (user.emailVerified === true) {
    await db
      .update(authUsers)
      .set({ emailVerifiedAt: new Date() })
      .where(and(eq(authUsers.id, user.id), isNull(authUsers.emailVerifiedAt)));
  }
}

// Whether the account had another way to sign in than this new provider account.
async function hasOtherSignInMethod(
  db: Database,
  account: { userId: string; providerId: string },
): Promise<boolean> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(authAccounts)
    .where(
      and(eq(authAccounts.userId, account.userId), ne(authAccounts.providerId, account.providerId)),
    );
  return (row?.count ?? 0) > 0;
}

// The last sign-in of an account: every session is created by a sign-in (#216).
async function recordSignIn(
  db: Database,
  session: { userId: string; createdAt: Date },
): Promise<void> {
  await db
    .update(authUsers)
    .set({ lastSignedInAt: session.createdAt })
    .where(eq(authUsers.id, session.userId));
}

// Better Auth (ADR-003) embedded and called server side only: no HTTP handler, no cookies.
// Sessions are bearer tokens the BFF keeps in its own cookie. Rate limiting and lockouts are
// Pilo's (application layer), so Better Auth's are disabled. OAuth providers come from the
// instance settings: the registry rebuilds the instance when they change.
export function createBetterAuth(
  db: Database,
  dependencies: BetterAuthDependencies,
  providers: OAuthProvidersConfiguration,
) {
  return betterAuth({
    secret: dependencies.secret,
    baseURL: BETTER_AUTH_INTERNAL_BASE_URL,
    // Session tokens are hashed at rest (ADR-013 § 9).
    database: withHashedSessionTokens(
      drizzleAdapter(db, {
        provider: 'pg',
        schema: {
          user: authUsers,
          session: authSessions,
          account: authAccounts,
          verification: authVerifications,
        },
      }),
    ),
    advanced: {
      database: { generateId: ({ model }: { model: string }) => dependencies.generateId(model) },
    },
    rateLimit: { enabled: false },
    // Its log lines go through the process logger, redacted (#70), never to the console raw.
    logger: betterAuthLogger(),
    verification: {
      storeIdentifier: {
        default: 'plain',
        overrides: { [PASSWORD_RESET_IDENTIFIER_PREFIX]: 'hashed' },
      },
    },
    session: { expiresIn: SESSION_EXPIRES_IN_SECONDS, updateAge: SESSION_UPDATE_AGE_SECONDS },
    user: {
      additionalFields: {
        // Accepted as input because the HTTP handler is never exposed: only use cases call it.
        // Not required by Better Auth: the create hook below always sets them (NOT NULL columns).
        locale: { type: 'string', required: false },
        access: { type: 'string', required: false },
        // Written by Pilo (pending email change, #404); cleared below when the address changes.
        pendingEmail: { type: 'string', required: false, input: false },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user: Record<string, unknown>) => ({
            data: {
              ...user,
              locale: user['locale'] ?? (await oauthLocale()),
              access: user['access'] ?? (await dependencies.signUpAccess(String(user['email']))),
            },
          }),
          after: (user: { id: string; emailVerified?: boolean }) => recordVerification(db, user),
        },
        update: {
          // The address changes: the pending change is over, in the same write (#404).
          before: async (changes: Record<string, unknown>) =>
            'email' in changes ? { data: { ...changes, pendingEmail: null } } : undefined,
          after: (user: { id: string; emailVerified?: boolean }) => recordVerification(db, user),
        },
      },
      session: {
        create: {
          after: (session: { userId: string; createdAt: Date }) => recordSignIn(db, session),
        },
      },
      account: {
        create: {
          // A provider added to an account that already had a way to sign in: a link (#219).
          // An account created through the provider has no other.
          after: async (account: { userId: string; providerId: string }) => {
            if (await hasOtherSignInMethod(db, account)) {
              await dependencies.signInMethodLinked(account.userId, account.providerId);
            }
          },
        },
      },
    },
    account: {
      // State (with the PKCE verifier) is kept in the database. The caller binds it to the
      // browser itself (its own cookie): there is no browser cookie on Pilo's side.
      storeStateStrategy: 'database',
      skipStateCookieCheck: true,
      // A provider is linked to the account holding its address only when both sides verified it:
      // the provider says so (no provider is trusted without it) and the account confirmed its
      // own address, so nobody pre-registers an address to take over its future sign-ins. The
      // account's owner is told at once (#219).
      accountLinking: {
        enabled: true,
        trustedProviders: [],
        allowDifferentEmails: false,
        requireLocalEmailVerified: true,
      },
      // Provider tokens are not used by Pilo; they are stored encrypted anyway.
      encryptOAuthTokens: true,
    },
    socialProviders: providers.social,
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: PASSWORD_RESET_TTL_SECONDS,
      sendResetPassword: ({ user, token }) => dependencies.sendPasswordReset(user.email, token),
      onPasswordReset: ({ user }) => dependencies.passwordChanged(user.id),
    },
    emailVerification: { autoSignInAfterVerification: true },
    plugins: [
      bearer(),
      emailOTP({
        otpLength: VERIFICATION_CODE_LENGTH,
        expiresIn: VERIFICATION_CODE_TTL_SECONDS,
        allowedAttempts: ATTEMPT_POLICIES.signUpCode.maxFailures,
        storeOTP: 'hashed',
        sendVerificationOnSignUp: true,
        overrideDefaultEmailVerification: true,
        disableSignUp: true,
        // An email change is verified with a code sent to the new address (#404).
        changeEmail: { enabled: true },
        sendVerificationOTP: ({ email, otp, type }, context) => {
          const accountId = context?.context.session?.user.id;
          return type === EMAIL_CHANGE_CODE_TYPE && accountId
            ? dependencies.sendEmailChangeCode(accountId, email, otp)
            : dependencies.sendVerificationCode(email, otp);
        },
      }),
      // OIDC providers declared by the admin, used like built-in ones (same endpoints).
      genericOAuth({ config: providers.generic }),
    ],
  });
}
