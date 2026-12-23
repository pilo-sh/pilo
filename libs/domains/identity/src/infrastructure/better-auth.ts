import { and, eq, isNotNull, isNull, ne, sql } from 'drizzle-orm';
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
  CREDENTIAL_PROVIDER_ID,
  EMAIL_CHANGE_CODE_TYPE,
  OAUTH_FLOW,
  OAUTH_LINK_ERRORS,
  PASSWORD_RESET_IDENTIFIER_PREFIX,
  SESSION_EXPIRES_IN_SECONDS,
  SESSION_CLIENT,
  SESSION_GATE,
} from './identity.constants.js';
import { sessionEndsAt } from '../domain/session-lifetime.js';
import { betterAuthLogger } from './better-auth-logger.js';
import { withHashedSessionTokens } from './hashed-session-tokens.js';
import {
  authAccounts,
  authSessions,
  authTwoFactors,
  authUsers,
  authVerifications,
} from './identity.schema.js';
import type {
  BetterAuthDependencies,
  OAuthProvidersConfiguration,
  ProviderUserInfo,
} from './identity.types.js';
import { linkOwnerOf, sameLinkOwner } from './oauth-state.js';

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

// Whether the account already signs in with this provider.
async function providerLinked(db: Database, userId: string, providerId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: authAccounts.id })
    .from(authAccounts)
    .where(and(eq(authAccounts.userId, userId), eq(authAccounts.providerId, providerId)))
    .limit(1);
  return row !== undefined;
}

// Called by Better Auth with what a provider answered, before it creates an account, links an
// identity or signs in. It keeps the provider's address for the identity (#424), and it is where a
// state is held to what it was started for: a link is completed by the session and the account
// that started it and never as a sign-in, a sign-in's state never links. A link also needs an
// address the provider verified, and a provider the account does not sign in with yet.
async function gateProviderIdentity(
  db: Database,
  { user, source }: ProviderUserInfo,
): Promise<{ error: string } | undefined> {
  if (source.method !== 'oauth') {
    return undefined;
  }
  const flow = OAUTH_FLOW.getStore();
  const expected = flow?.link ?? null;
  if (!sameLinkOwner(linkOwnerOf(await getOAuthState()), expected)) {
    return { error: OAUTH_LINK_ERRORS.stateMismatch };
  }
  if (flow) {
    flow.providerEmail = typeof user.email === 'string' ? user.email.trim().toLowerCase() : null;
  }
  if (!expected) {
    return undefined;
  }
  if (source.action !== 'link-account' || String(user.id) !== expected.accountId) {
    return { error: OAUTH_LINK_ERRORS.stateMismatch };
  }
  if (user.emailVerified !== true) {
    return { error: OAUTH_LINK_ERRORS.emailNotVerified };
  }
  if (await providerLinked(db, expected.accountId, source.oauth?.providerId ?? '')) {
    return { error: OAUTH_LINK_ERRORS.alreadyLinked };
  }
  return undefined;
}

// The address the provider gave for an identity, kept when it is created and when it signs in.
async function recordProviderEmail(db: Database, account: { id?: string }): Promise<void> {
  const email = OAUTH_FLOW.getStore()?.providerEmail;
  if (email && account.id) {
    await db
      .update(authAccounts)
      .set({ providerEmail: email })
      .where(eq(authAccounts.id, account.id));
  }
}

// Called by Better Auth before it writes any session (#432). An account with two-factor
// authentication on gets one only where its second factor was just proven (the authenticator's
// `openSession`): every other sign-in (password, provider, emailed code, and any Better Auth may
// add) is refused here, whoever called it, and the account is noted for the caller to ask for the
// second step. The rule sits where sessions are born, so no sign-in path can forget it.
async function gateSession(db: Database, session: { userId: string }): Promise<boolean> {
  const [enrolment] = await db
    .select({ userId: authTwoFactors.userId })
    .from(authTwoFactors)
    .where(and(eq(authTwoFactors.userId, session.userId), isNotNull(authTwoFactors.enabledAt)))
    .limit(1);
  if (!enrolment) {
    return true;
  }
  const gate = SESSION_GATE.getStore();
  if (gate?.secondFactorProvenFor === session.userId) {
    return true;
  }
  if (gate) {
    gate.refusedFor = session.userId;
  }
  return false;
}

// What every session is born with (ADR-028 §§ 3, 5): how the person proved who they are, and its
// end under the application's lifetimes. A session born outside a known sign-in path records no
// method: it is never taken for a second step.
async function bornSession(
  db: Database,
  dependencies: BetterAuthDependencies,
  session: Record<string, unknown> & { userId: string },
): Promise<false | { data: Record<string, unknown> }> {
  if (!(await gateSession(db, session))) {
    return false;
  }
  const gate = SESSION_GATE.getStore();
  const client = SESSION_CLIENT.getStore();
  const now = new Date();
  const twoFactor = gate?.secondFactorProvenFor === session.userId;
  return {
    data: {
      ...session,
      // The visitor the application forwarded (ADR-028 § 4).
      ipAddress: client?.ipAddress ?? null,
      userAgent: client?.userAgent ?? null,
      expiresAt: sessionEndsAt(
        { createdAt: now, lastActiveAt: now },
        await dependencies.sessionLifetimes(),
      ),
      authenticatedAt: now,
      authenticationMethods: (gate?.methods ?? []).join(' '),
      twoFactorAt: twoFactor ? now : null,
    },
  };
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
    // Pilo decides when a session ends and extends it (ADR-028 § 5): the end is set when the
    // session is born and pushed further by its use (better-auth-authenticator.ts). Better Auth
    // only refuses a session past that end; it never extends one itself.
    session: {
      expiresIn: SESSION_EXPIRES_IN_SECONDS,
      disableSessionRefresh: true,
      additionalFields: {
        authenticatedAt: { type: 'date', required: false, input: false },
        authenticationMethods: { type: 'string', required: false, input: false },
        twoFactorAt: { type: 'date', required: false, input: false },
      },
    },
    user: {
      additionalFields: {
        // Accepted as input because the HTTP handler is never exposed: only use cases call it.
        // Not required by Better Auth: the create hook below always sets them (NOT NULL columns).
        locale: { type: 'string', required: false },
        access: { type: 'string', required: false },
        // Written by Pilo (pending email change, #404); cleared below when the address changes.
        pendingEmail: { type: 'string', required: false, input: false },
      },
      validateUserInfo: (data: ProviderUserInfo) => gateProviderIdentity(db, data),
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user: Record<string, unknown>) => ({
            data: {
              ...user,
              locale: user['locale'] ?? (await oauthLocale()),
              access:
                user['access'] ??
                (await dependencies.signUpAccess(
                  String(user['email']),
                  user['emailVerified'] === true,
                )),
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
          before: (session: Record<string, unknown> & { userId: string }) =>
            bornSession(db, dependencies, session),
          after: (session: { userId: string; createdAt: Date }) => recordSignIn(db, session),
        },
      },
      account: {
        create: {
          // A provider added to an account that already had a way to sign in: a link (#219).
          // An account created through the provider has no other.
          // A first password set by a reset is not a provider: `passwordChanged` tells of it.
          after: async (account: { id?: string; userId: string; providerId: string }) => {
            await recordProviderEmail(db, account);
            if (
              account.providerId !== CREDENTIAL_PROVIDER_ID &&
              (await hasOtherSignInMethod(db, account))
            ) {
              await dependencies.signInMethodLinked(account.userId, account.providerId);
            }
          },
        },
        update: {
          after: (account: { id?: string }) => recordProviderEmail(db, account),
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
      // `allowDifferentEmails` is only read when a signed-in person links a provider themselves
      // (#424): the identity they prove at the provider may have another address than their
      // account, which keeps its own. A sign-in still links by the address alone, as above.
      accountLinking: {
        enabled: true,
        trustedProviders: [],
        allowDifferentEmails: true,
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
      // Pilo ends the sessions itself once the reset is done, and tells the application.
      revokeSessionsOnPasswordReset: false,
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
