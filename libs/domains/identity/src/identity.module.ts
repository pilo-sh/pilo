import { type DynamicModule, Module } from '@nestjs/common';
import { DATABASE, type Database } from '@pilo/database';
import { SECRET_CIPHER, type SecretCipher } from '@pilo/encryption';
import { generateId } from '@pilo/ids';
import { OUTBOUND_GATE, type OutboundGate } from '@pilo/outbound';
import { RATE_LIMITER, type RateLimiter } from '@pilo/rate-limit';
import { ChangeAccountAccess } from './application/change-account-access.js';
import { CancelEmailChange } from './application/cancel-email-change.js';
import { ChangeMyPassword } from './application/change-my-password.js';
import { CheckEmail } from './application/check-email.js';
import { CompleteOAuth } from './application/complete-oauth.js';
import { CompleteProviderLink } from './application/complete-provider-link.js';
import { CompletePasswordReset } from './application/complete-password-reset.js';
import { CompleteTwoFactor } from './application/complete-two-factor.js';
import { DisableTwoFactor } from './application/disable-two-factor.js';
import { EnableTwoFactor } from './application/enable-two-factor.js';
import { RegenerateRecoveryCodes } from './application/regenerate-recovery-codes.js';
import { SecondFactor } from './application/second-factor.js';
import { SecondStep } from './application/second-step.js';
import { StartTwoFactorSetup } from './application/start-two-factor-setup.js';
import { TurnOffAccountTwoFactor } from './application/turn-off-account-two-factor.js';
import { ConfigureOAuthProvider } from './application/configure-oauth-provider.js';
import { FindAccount } from './application/find-account.js';
import { ListAccounts } from './application/list-accounts.js';
import { DeleteAccount } from './application/delete-account.js';
import { DeleteMyAccount } from './application/delete-my-account.js';
import { ManageAccount } from './application/manage-account.js';
import { GetAccounts } from './application/get-accounts.js';
import { DescribeEarlyAccess } from './application/describe-early-access.js';
import { GetCurrentSession } from './application/get-current-session.js';
import { GetIdentitySettings } from './application/get-identity-settings.js';
import { InspectPasswordReset } from './application/inspect-password-reset.js';
import { ListOAuthProviders } from './application/list-oauth-providers.js';
import { ListSignInMethods } from './application/list-sign-in-methods.js';
import { ListSignInProviders } from './application/list-sign-in-providers.js';
import { RemoveOAuthProvider } from './application/remove-oauth-provider.js';
import {
  ACCOUNT_AVATAR_STORE,
  ACCOUNT_REPOSITORY,
  ATTEMPT_COUNTER_REPOSITORY,
  ACCOUNT_REFERENCES,
  APPLICATION_NAMING,
  AUTHENTICATOR,
  BETTER_AUTH,
  IDENTITY_EMAIL_NOTIFIER,
  SIGN_UP_INVITATIONS,
  IDENTITY_OPTIONS,
  IDENTITY_SETTINGS_REPOSITORY,
  OAUTH_PROVIDER_REPOSITORY,
  OAUTH_DESTINATIONS,
  TWO_FACTOR_CHALLENGE_REPOSITORY,
  TWO_FACTOR_CODES,
  TWO_FACTOR_REPOSITORY,
} from './application/identity.constants.js';
import type {
  AccountReferences,
  AccountAvatarStore,
  AccountRepository,
  ApplicationNaming,
  AttemptCounterRepository,
  Authenticator,
  IdentityEmailNotifier,
  IdentitySettingsRepository,
  OAuthDestinations,
  OAuthProviderRepository,
  SignUpInvitations,
  TwoFactorChallengeRepository,
  TwoFactorCodes,
  TwoFactorRepository,
} from './application/identity.types.js';
import { RequestPasswordReset } from './application/request-password-reset.js';
import { ResendEmailChangeCode } from './application/resend-email-change-code.js';
import { ResendVerificationCode } from './application/resend-verification-code.js';
import { SignIn } from './application/sign-in.js';
import { SignOut } from './application/sign-out.js';
import { ResolveSignUpAccess } from './application/resolve-sign-up-access.js';
import { SignUp } from './application/sign-up.js';
import { StartEmailChange } from './application/start-email-change.js';
import { StartOAuth } from './application/start-oauth.js';
import { StartProviderLink } from './application/start-provider-link.js';
import { UnlinkProvider } from './application/unlink-provider.js';
import { UpdateIdentitySettings } from './application/update-identity-settings.js';
import { UpdateMyProfile } from './application/update-my-profile.js';
import { AccountAvatars } from './application/account-avatars.js';
import { ChangeMyAvatar, RemoveAccountAvatar } from './application/change-account-avatar.js';
import { PostgresAccountAvatarStore } from './infrastructure/postgres-account-avatar.store.js';
import { AccountAvatarsController } from './presentation/http/account-avatars.controller.js';
import { VerifyEmailChange } from './application/verify-email-change.js';
import { VerifySignUpCode } from './application/verify-sign-up-code.js';
import {
  ID_PREFIXES,
  PASSWORD_RESET_TTL_SECONDS,
  VERIFICATION_CODE_TTL_SECONDS,
} from './domain/identity.constants.js';
import type { IdentityModuleOptions } from './domain/identity.types.js';
import { BetterAuthAuthenticator } from './infrastructure/better-auth-authenticator.js';
import { GatedOAuthDestinations } from './infrastructure/gated-oauth-destinations.js';
import { NodeTwoFactorCodes } from './infrastructure/node-two-factor-codes.js';
import { PostgresTwoFactorChallengeRepository } from './infrastructure/postgres-two-factor-challenge.repository.js';
import { PostgresTwoFactorRepository } from './infrastructure/postgres-two-factor.repository.js';
import { BetterAuthRegistry } from './infrastructure/better-auth-registry.js';
import { PostgresAccountRepository } from './infrastructure/postgres-account.repository.js';
import { PostgresAttemptCounterRepository } from './infrastructure/postgres-attempt-counter.repository.js';
import { PostgresIdentitySettingsRepository } from './infrastructure/postgres-identity-settings.repository.js';
import { PostgresOAuthProviderRepository } from './infrastructure/postgres-oauth-provider.repository.js';
import { AuthController } from './presentation/http/auth.controller.js';
import { MySessions } from './application/my-sessions.js';
import { PostgresSessions } from './infrastructure/postgres-sessions.js';
import { IDENTITY_EVENT_WRITER } from './infrastructure/identity.constants.js';
import type { IdentityEventWriter } from './infrastructure/identity.types.js';
import { IdentityAdminController } from './presentation/http/identity-admin.controller.js';
import { MeController } from './presentation/http/me.controller.js';
import { SignInMethodsController } from './presentation/http/sign-in-methods.controller.js';
import { OAuthController } from './presentation/http/oauth.controller.js';
import { TwoFactorController } from './presentation/http/two-factor.controller.js';

function idFor(model: string): string {
  return generateId(ID_PREFIXES[model as keyof typeof ID_PREFIXES] ?? 'id');
}

// Use cases stay framework-free: they are wired here with factories. IDENTITY_EMAIL_NOTIFIER
// SIGN_UP_INVITATIONS and APPLICATION_NAMING are provided globally by apps/api. Global, so that the apps/api bridges (also global) can use
// the exported use cases without a module import cycle.
@Module({})
export class IdentityModule {
  static forRoot(options: IdentityModuleOptions): DynamicModule {
    return {
      module: IdentityModule,
      global: true,
      controllers: [
        AuthController,
        OAuthController,
        MeController,
        SignInMethodsController,
        TwoFactorController,
        IdentityAdminController,
        AccountAvatarsController,
      ],
      providers: [
        { provide: IDENTITY_OPTIONS, useValue: options },
        {
          provide: ACCOUNT_REPOSITORY,
          useFactory: (db: Database) => new PostgresAccountRepository(db),
          inject: [DATABASE],
        },
        {
          provide: ATTEMPT_COUNTER_REPOSITORY,
          useFactory: (db: Database) => new PostgresAttemptCounterRepository(db),
          inject: [DATABASE],
        },
        {
          provide: IDENTITY_SETTINGS_REPOSITORY,
          useFactory: (db: Database) => new PostgresIdentitySettingsRepository(db),
          inject: [DATABASE],
        },
        {
          provide: OAUTH_PROVIDER_REPOSITORY,
          useFactory: (db: Database) => new PostgresOAuthProviderRepository(db),
          inject: [DATABASE],
        },
        {
          provide: OAUTH_DESTINATIONS,
          useFactory: (gate: OutboundGate) => new GatedOAuthDestinations(gate),
          inject: [OUTBOUND_GATE],
        },
        {
          provide: TWO_FACTOR_REPOSITORY,
          useFactory: (db: Database) => new PostgresTwoFactorRepository(db),
          inject: [DATABASE],
        },
        {
          provide: TWO_FACTOR_CHALLENGE_REPOSITORY,
          useFactory: (db: Database) => new PostgresTwoFactorChallengeRepository(db),
          inject: [DATABASE],
        },
        {
          // Recovery code hashes are keyed with the instance's authentication secret.
          provide: TWO_FACTOR_CODES,
          useFactory: (moduleOptions: IdentityModuleOptions) =>
            new NodeTwoFactorCodes(moduleOptions.authSecret),
          inject: [IDENTITY_OPTIONS],
        },
        {
          provide: SecondStep,
          useFactory: (
            accounts: AccountRepository,
            challenges: TwoFactorChallengeRepository,
            codes: TwoFactorCodes,
          ) => new SecondStep(accounts, challenges, codes),
          inject: [ACCOUNT_REPOSITORY, TWO_FACTOR_CHALLENGE_REPOSITORY, TWO_FACTOR_CODES],
        },
        {
          provide: SecondFactor,
          useFactory: (
            twoFactors: TwoFactorRepository,
            codes: TwoFactorCodes,
            cipher: SecretCipher,
            counters: AttemptCounterRepository,
          ) => new SecondFactor(twoFactors, codes, cipher, counters),
          inject: [
            TWO_FACTOR_REPOSITORY,
            TWO_FACTOR_CODES,
            SECRET_CIPHER,
            ATTEMPT_COUNTER_REPOSITORY,
          ],
        },
        {
          provide: StartTwoFactorSetup,
          useFactory: (
            authenticator: Authenticator,
            accounts: AccountRepository,
            counters: AttemptCounterRepository,
            rateLimiter: RateLimiter,
            twoFactors: TwoFactorRepository,
            codes: TwoFactorCodes,
            cipher: SecretCipher,
            naming: ApplicationNaming,
          ) =>
            new StartTwoFactorSetup(
              authenticator,
              accounts,
              counters,
              rateLimiter,
              twoFactors,
              codes,
              cipher,
              naming,
            ),
          inject: [
            AUTHENTICATOR,
            ACCOUNT_REPOSITORY,
            ATTEMPT_COUNTER_REPOSITORY,
            RATE_LIMITER,
            TWO_FACTOR_REPOSITORY,
            TWO_FACTOR_CODES,
            SECRET_CIPHER,
            APPLICATION_NAMING,
          ],
        },
        {
          provide: EnableTwoFactor,
          useFactory: (
            authenticator: Authenticator,
            accounts: AccountRepository,
            rateLimiter: RateLimiter,
            twoFactors: TwoFactorRepository,
            codes: TwoFactorCodes,
            secondFactor: SecondFactor,
            notifier: IdentityEmailNotifier,
          ) =>
            new EnableTwoFactor(
              authenticator,
              accounts,
              rateLimiter,
              twoFactors,
              codes,
              secondFactor,
              notifier,
            ),
          inject: [
            AUTHENTICATOR,
            ACCOUNT_REPOSITORY,
            RATE_LIMITER,
            TWO_FACTOR_REPOSITORY,
            TWO_FACTOR_CODES,
            SecondFactor,
            IDENTITY_EMAIL_NOTIFIER,
          ],
        },
        {
          provide: RegenerateRecoveryCodes,
          useFactory: (
            authenticator: Authenticator,
            accounts: AccountRepository,
            counters: AttemptCounterRepository,
            rateLimiter: RateLimiter,
            twoFactors: TwoFactorRepository,
            codes: TwoFactorCodes,
          ) =>
            new RegenerateRecoveryCodes(
              authenticator,
              accounts,
              counters,
              rateLimiter,
              twoFactors,
              codes,
            ),
          inject: [
            AUTHENTICATOR,
            ACCOUNT_REPOSITORY,
            ATTEMPT_COUNTER_REPOSITORY,
            RATE_LIMITER,
            TWO_FACTOR_REPOSITORY,
            TWO_FACTOR_CODES,
          ],
        },
        {
          provide: DisableTwoFactor,
          useFactory: (
            authenticator: Authenticator,
            accounts: AccountRepository,
            counters: AttemptCounterRepository,
            rateLimiter: RateLimiter,
            twoFactors: TwoFactorRepository,
            secondFactor: SecondFactor,
            secondStep: SecondStep,
            notifier: IdentityEmailNotifier,
          ) =>
            new DisableTwoFactor(
              authenticator,
              accounts,
              counters,
              rateLimiter,
              twoFactors,
              secondFactor,
              secondStep,
              notifier,
            ),
          inject: [
            AUTHENTICATOR,
            ACCOUNT_REPOSITORY,
            ATTEMPT_COUNTER_REPOSITORY,
            RATE_LIMITER,
            TWO_FACTOR_REPOSITORY,
            SecondFactor,
            SecondStep,
            IDENTITY_EMAIL_NOTIFIER,
          ],
        },
        {
          provide: CompleteTwoFactor,
          useFactory: (
            authenticator: Authenticator,
            accounts: AccountRepository,
            rateLimiter: RateLimiter,
            twoFactors: TwoFactorRepository,
            challenges: TwoFactorChallengeRepository,
            codes: TwoFactorCodes,
            secondFactor: SecondFactor,
          ) =>
            new CompleteTwoFactor(
              authenticator,
              accounts,
              rateLimiter,
              twoFactors,
              challenges,
              codes,
              secondFactor,
            ),
          inject: [
            AUTHENTICATOR,
            ACCOUNT_REPOSITORY,
            RATE_LIMITER,
            TWO_FACTOR_REPOSITORY,
            TWO_FACTOR_CHALLENGE_REPOSITORY,
            TWO_FACTOR_CODES,
            SecondFactor,
          ],
        },
        {
          provide: TurnOffAccountTwoFactor,
          useFactory: (
            accounts: AccountRepository,
            twoFactors: TwoFactorRepository,
            secondStep: SecondStep,
            notifier: IdentityEmailNotifier,
            authenticator: Authenticator,
          ) =>
            new TurnOffAccountTwoFactor(accounts, twoFactors, secondStep, notifier, authenticator),
          inject: [
            ACCOUNT_REPOSITORY,
            TWO_FACTOR_REPOSITORY,
            SecondStep,
            IDENTITY_EMAIL_NOTIFIER,
            AUTHENTICATOR,
          ],
        },
        {
          provide: BETTER_AUTH,
          useFactory: (
            db: Database,
            moduleOptions: IdentityModuleOptions,
            accounts: AccountRepository,
            settings: IdentitySettingsRepository,
            notifier: IdentityEmailNotifier,
            providers: OAuthProviderRepository,
            cipher: SecretCipher,
            resolveSignUpAccess: ResolveSignUpAccess,
            gate: OutboundGate,
          ) =>
            new BetterAuthRegistry(
              db,
              {
                secret: moduleOptions.authSecret,
                generateId: idFor,
                sendVerificationCode: async (email, code) => {
                  const account = await accounts.findByEmail(email);
                  if (account) {
                    await notifier.sendVerificationCode({
                      email,
                      code,
                      firstName: account.firstName,
                      locale: account.locale,
                      expiresInMinutes: VERIFICATION_CODE_TTL_SECONDS / 60,
                    });
                  }
                },
                sendEmailChangeCode: async (accountId, newEmail, code) => {
                  const account = await accounts.findById(accountId);
                  if (account) {
                    await notifier.sendEmailChangeCode({
                      newEmail,
                      code,
                      firstName: account.firstName,
                      locale: account.locale,
                      expiresInMinutes: VERIFICATION_CODE_TTL_SECONDS / 60,
                    });
                  }
                },
                sendPasswordReset: async (email, token) => {
                  const account = await accounts.findByEmail(email);
                  const resetUrl = (await settings.get()).passwordResetUrlFor(token);
                  if (account && resetUrl) {
                    await notifier.sendPasswordResetLink({
                      email,
                      resetUrl,
                      firstName: account.firstName,
                      locale: account.locale,
                      expiresInMinutes: PASSWORD_RESET_TTL_SECONDS / 60,
                    });
                  }
                },
                signUpAccess: (email, emailVerified) =>
                  resolveSignUpAccess.execute({ email, emailVerified }),
                passwordChanged: async (accountId) => {
                  const account = await accounts.findById(accountId);
                  if (account) {
                    await notifier.sendPasswordChanged({
                      email: account.email,
                      firstName: account.firstName,
                      locale: account.locale,
                    });
                  }
                },
                sessionLifetimes: async () => (await settings.get()).sessions,
                signInMethodLinked: async (accountId, providerId) => {
                  const [account, provider] = await Promise.all([
                    accounts.findById(accountId),
                    providers.find(providerId),
                  ]);
                  if (account) {
                    await notifier.sendSignInMethodLinked({
                      email: account.email,
                      firstName: account.firstName,
                      locale: account.locale,
                      providerName: provider?.toState().displayName ?? providerId,
                    });
                  }
                },
              },
              providers,
              cipher,
              gate,
            ),
          inject: [
            DATABASE,
            IDENTITY_OPTIONS,
            ACCOUNT_REPOSITORY,
            IDENTITY_SETTINGS_REPOSITORY,
            IDENTITY_EMAIL_NOTIFIER,
            OAUTH_PROVIDER_REPOSITORY,
            SECRET_CIPHER,
            ResolveSignUpAccess,
            OUTBOUND_GATE,
          ],
        },
        {
          provide: DescribeEarlyAccess,
          useFactory: (invitations: SignUpInvitations) => new DescribeEarlyAccess(invitations),
          inject: [SIGN_UP_INVITATIONS],
        },
        {
          provide: ResolveSignUpAccess,
          useFactory: (settings: IdentitySettingsRepository, invitations: SignUpInvitations) =>
            new ResolveSignUpAccess(settings, invitations),
          inject: [IDENTITY_SETTINGS_REPOSITORY, SIGN_UP_INVITATIONS],
        },
        {
          provide: AUTHENTICATOR,
          useFactory: (
            registry: BetterAuthRegistry,
            db: Database,
            settings: IdentitySettingsRepository,
            events: IdentityEventWriter,
          ) =>
            new BetterAuthAuthenticator(registry, db, settings, new PostgresSessions(db, events)),
          inject: [BETTER_AUTH, DATABASE, IDENTITY_SETTINGS_REPOSITORY, IDENTITY_EVENT_WRITER],
        },
        {
          provide: MySessions,
          useFactory: (
            authenticator: Authenticator,
            accounts: AccountRepository,
            settings: IdentitySettingsRepository,
          ) => new MySessions(authenticator, accounts, settings),
          inject: [AUTHENTICATOR, ACCOUNT_REPOSITORY, IDENTITY_SETTINGS_REPOSITORY],
        },
        {
          provide: CheckEmail,
          useFactory: (accounts: AccountRepository, rateLimiter: RateLimiter) =>
            new CheckEmail(accounts, rateLimiter),
          inject: [ACCOUNT_REPOSITORY, RATE_LIMITER],
        },
        {
          provide: SignUp,
          useFactory: (
            authenticator: Authenticator,
            accounts: AccountRepository,
            signUpAccess: ResolveSignUpAccess,
            rateLimiter: RateLimiter,
          ) => new SignUp(authenticator, accounts, signUpAccess, rateLimiter),
          inject: [AUTHENTICATOR, ACCOUNT_REPOSITORY, ResolveSignUpAccess, RATE_LIMITER],
        },
        {
          provide: ResendVerificationCode,
          useFactory: (
            authenticator: Authenticator,
            accounts: AccountRepository,
            rateLimiter: RateLimiter,
          ) => new ResendVerificationCode(authenticator, accounts, rateLimiter),
          inject: [AUTHENTICATOR, ACCOUNT_REPOSITORY, RATE_LIMITER],
        },
        {
          provide: VerifySignUpCode,
          useFactory: (
            authenticator: Authenticator,
            accounts: AccountRepository,
            counters: AttemptCounterRepository,
            rateLimiter: RateLimiter,
            secondStep: SecondStep,
          ) => new VerifySignUpCode(authenticator, accounts, counters, rateLimiter, secondStep),
          inject: [
            AUTHENTICATOR,
            ACCOUNT_REPOSITORY,
            ATTEMPT_COUNTER_REPOSITORY,
            RATE_LIMITER,
            SecondStep,
          ],
        },
        {
          provide: SignIn,
          useFactory: (
            authenticator: Authenticator,
            accounts: AccountRepository,
            counters: AttemptCounterRepository,
            rateLimiter: RateLimiter,
            secondStep: SecondStep,
          ) => new SignIn(authenticator, accounts, counters, rateLimiter, secondStep),
          inject: [
            AUTHENTICATOR,
            ACCOUNT_REPOSITORY,
            ATTEMPT_COUNTER_REPOSITORY,
            RATE_LIMITER,
            SecondStep,
          ],
        },
        {
          provide: SignOut,
          useFactory: (authenticator: Authenticator) => new SignOut(authenticator),
          inject: [AUTHENTICATOR],
        },
        {
          provide: GetAccounts,
          useFactory: (accounts: AccountRepository) => new GetAccounts(accounts),
          inject: [ACCOUNT_REPOSITORY],
        },
        {
          provide: GetCurrentSession,
          useFactory: (authenticator: Authenticator, accounts: AccountRepository) =>
            new GetCurrentSession(authenticator, accounts),
          inject: [AUTHENTICATOR, ACCOUNT_REPOSITORY],
        },
        {
          provide: UpdateMyProfile,
          useFactory: (
            authenticator: Authenticator,
            accounts: AccountRepository,
            avatars: AccountAvatarStore,
          ) => new UpdateMyProfile(authenticator, accounts, avatars),
          inject: [AUTHENTICATOR, ACCOUNT_REPOSITORY, ACCOUNT_AVATAR_STORE],
        },
        {
          provide: ACCOUNT_AVATAR_STORE,
          useFactory: (db: Database) => new PostgresAccountAvatarStore(db),
          inject: [DATABASE],
        },
        {
          provide: AccountAvatars,
          useFactory: (avatars: AccountAvatarStore, accounts: AccountRepository) =>
            new AccountAvatars(avatars, accounts),
          inject: [ACCOUNT_AVATAR_STORE, ACCOUNT_REPOSITORY],
        },
        {
          provide: ChangeMyAvatar,
          useFactory: (
            authenticator: Authenticator,
            accounts: AccountRepository,
            avatars: AccountAvatars,
          ) => new ChangeMyAvatar(authenticator, accounts, avatars),
          inject: [AUTHENTICATOR, ACCOUNT_REPOSITORY, AccountAvatars],
        },
        {
          provide: RemoveAccountAvatar,
          useFactory: (accounts: AccountRepository, avatars: AccountAvatars) =>
            new RemoveAccountAvatar(accounts, avatars),
          inject: [ACCOUNT_REPOSITORY, AccountAvatars],
        },
        {
          provide: ChangeMyPassword,
          useFactory: (
            authenticator: Authenticator,
            accounts: AccountRepository,
            counters: AttemptCounterRepository,
            rateLimiter: RateLimiter,
            notifier: IdentityEmailNotifier,
          ) => new ChangeMyPassword(authenticator, accounts, counters, rateLimiter, notifier),
          inject: [
            AUTHENTICATOR,
            ACCOUNT_REPOSITORY,
            ATTEMPT_COUNTER_REPOSITORY,
            RATE_LIMITER,
            IDENTITY_EMAIL_NOTIFIER,
          ],
        },
        {
          provide: StartEmailChange,
          useFactory: (
            authenticator: Authenticator,
            accounts: AccountRepository,
            counters: AttemptCounterRepository,
            rateLimiter: RateLimiter,
          ) => new StartEmailChange(authenticator, accounts, counters, rateLimiter),
          inject: [AUTHENTICATOR, ACCOUNT_REPOSITORY, ATTEMPT_COUNTER_REPOSITORY, RATE_LIMITER],
        },
        {
          provide: ResendEmailChangeCode,
          useFactory: (
            authenticator: Authenticator,
            accounts: AccountRepository,
            rateLimiter: RateLimiter,
          ) => new ResendEmailChangeCode(authenticator, accounts, rateLimiter),
          inject: [AUTHENTICATOR, ACCOUNT_REPOSITORY, RATE_LIMITER],
        },
        {
          provide: VerifyEmailChange,
          useFactory: (
            authenticator: Authenticator,
            accounts: AccountRepository,
            counters: AttemptCounterRepository,
            rateLimiter: RateLimiter,
            notifier: IdentityEmailNotifier,
          ) => new VerifyEmailChange(authenticator, accounts, counters, rateLimiter, notifier),
          inject: [
            AUTHENTICATOR,
            ACCOUNT_REPOSITORY,
            ATTEMPT_COUNTER_REPOSITORY,
            RATE_LIMITER,
            IDENTITY_EMAIL_NOTIFIER,
          ],
        },
        {
          provide: CancelEmailChange,
          useFactory: (authenticator: Authenticator, accounts: AccountRepository) =>
            new CancelEmailChange(authenticator, accounts),
          inject: [AUTHENTICATOR, ACCOUNT_REPOSITORY],
        },
        {
          provide: RequestPasswordReset,
          useFactory: (
            authenticator: Authenticator,
            accounts: AccountRepository,
            settings: IdentitySettingsRepository,
            rateLimiter: RateLimiter,
          ) => new RequestPasswordReset(authenticator, accounts, settings, rateLimiter),
          inject: [AUTHENTICATOR, ACCOUNT_REPOSITORY, IDENTITY_SETTINGS_REPOSITORY, RATE_LIMITER],
        },
        {
          provide: InspectPasswordReset,
          useFactory: (
            authenticator: Authenticator,
            accounts: AccountRepository,
            rateLimiter: RateLimiter,
          ) => new InspectPasswordReset(authenticator, accounts, rateLimiter),
          inject: [AUTHENTICATOR, ACCOUNT_REPOSITORY, RATE_LIMITER],
        },
        {
          provide: CompletePasswordReset,
          useFactory: (
            authenticator: Authenticator,
            accounts: AccountRepository,
            counters: AttemptCounterRepository,
            rateLimiter: RateLimiter,
            secondStep: SecondStep,
          ) =>
            new CompletePasswordReset(authenticator, accounts, counters, rateLimiter, secondStep),
          inject: [
            AUTHENTICATOR,
            ACCOUNT_REPOSITORY,
            ATTEMPT_COUNTER_REPOSITORY,
            RATE_LIMITER,
            SecondStep,
          ],
        },
        {
          provide: StartOAuth,
          useFactory: (
            authenticator: Authenticator,
            providers: OAuthProviderRepository,
            rateLimiter: RateLimiter,
          ) => new StartOAuth(authenticator, providers, rateLimiter),
          inject: [AUTHENTICATOR, OAUTH_PROVIDER_REPOSITORY, RATE_LIMITER],
        },
        {
          provide: CompleteOAuth,
          useFactory: (
            authenticator: Authenticator,
            accounts: AccountRepository,
            providers: OAuthProviderRepository,
            rateLimiter: RateLimiter,
            secondStep: SecondStep,
          ) => new CompleteOAuth(authenticator, accounts, providers, rateLimiter, secondStep),
          inject: [
            AUTHENTICATOR,
            ACCOUNT_REPOSITORY,
            OAUTH_PROVIDER_REPOSITORY,
            RATE_LIMITER,
            SecondStep,
          ],
        },
        {
          provide: ListSignInMethods,
          useFactory: (authenticator: Authenticator, accounts: AccountRepository) =>
            new ListSignInMethods(authenticator, accounts),
          inject: [AUTHENTICATOR, ACCOUNT_REPOSITORY],
        },
        {
          provide: StartProviderLink,
          useFactory: (
            authenticator: Authenticator,
            accounts: AccountRepository,
            providers: OAuthProviderRepository,
            counters: AttemptCounterRepository,
            rateLimiter: RateLimiter,
          ) => new StartProviderLink(authenticator, accounts, providers, counters, rateLimiter),
          inject: [
            AUTHENTICATOR,
            ACCOUNT_REPOSITORY,
            OAUTH_PROVIDER_REPOSITORY,
            ATTEMPT_COUNTER_REPOSITORY,
            RATE_LIMITER,
          ],
        },
        {
          provide: CompleteProviderLink,
          useFactory: (
            authenticator: Authenticator,
            accounts: AccountRepository,
            providers: OAuthProviderRepository,
            rateLimiter: RateLimiter,
          ) => new CompleteProviderLink(authenticator, accounts, providers, rateLimiter),
          inject: [AUTHENTICATOR, ACCOUNT_REPOSITORY, OAUTH_PROVIDER_REPOSITORY, RATE_LIMITER],
        },
        {
          provide: UnlinkProvider,
          useFactory: (
            authenticator: Authenticator,
            accounts: AccountRepository,
            providers: OAuthProviderRepository,
            counters: AttemptCounterRepository,
            rateLimiter: RateLimiter,
            notifier: IdentityEmailNotifier,
          ) =>
            new UnlinkProvider(authenticator, accounts, providers, counters, rateLimiter, notifier),
          inject: [
            AUTHENTICATOR,
            ACCOUNT_REPOSITORY,
            OAUTH_PROVIDER_REPOSITORY,
            ATTEMPT_COUNTER_REPOSITORY,
            RATE_LIMITER,
            IDENTITY_EMAIL_NOTIFIER,
          ],
        },
        {
          provide: ListOAuthProviders,
          useFactory: (providers: OAuthProviderRepository) => new ListOAuthProviders(providers),
          inject: [OAUTH_PROVIDER_REPOSITORY],
        },
        {
          provide: ListSignInProviders,
          useFactory: (providers: OAuthProviderRepository) => new ListSignInProviders(providers),
          inject: [OAUTH_PROVIDER_REPOSITORY],
        },
        {
          provide: ConfigureOAuthProvider,
          useFactory: (
            providers: OAuthProviderRepository,
            cipher: SecretCipher,
            destinations: OAuthDestinations,
          ) => new ConfigureOAuthProvider(providers, cipher, destinations),
          inject: [OAUTH_PROVIDER_REPOSITORY, SECRET_CIPHER, OAUTH_DESTINATIONS],
        },
        {
          provide: RemoveOAuthProvider,
          useFactory: (providers: OAuthProviderRepository) => new RemoveOAuthProvider(providers),
          inject: [OAUTH_PROVIDER_REPOSITORY],
        },
        {
          provide: GetIdentitySettings,
          useFactory: (settings: IdentitySettingsRepository) => new GetIdentitySettings(settings),
          inject: [IDENTITY_SETTINGS_REPOSITORY],
        },
        {
          provide: UpdateIdentitySettings,
          useFactory: (settings: IdentitySettingsRepository) =>
            new UpdateIdentitySettings(settings),
          inject: [IDENTITY_SETTINGS_REPOSITORY],
        },
        {
          provide: FindAccount,
          useFactory: (accounts: AccountRepository) => new FindAccount(accounts),
          inject: [ACCOUNT_REPOSITORY],
        },
        {
          provide: ListAccounts,
          useFactory: (accounts: AccountRepository) => new ListAccounts(accounts),
          inject: [ACCOUNT_REPOSITORY],
        },
        {
          provide: ManageAccount,
          useFactory: (accounts: AccountRepository, authenticator: Authenticator) =>
            new ManageAccount(accounts, authenticator),
          inject: [ACCOUNT_REPOSITORY, AUTHENTICATOR],
        },
        {
          provide: DeleteAccount,
          useFactory: (
            accounts: AccountRepository,
            references: AccountReferences,
            authenticator: Authenticator,
          ) => new DeleteAccount(accounts, references, authenticator),
          inject: [ACCOUNT_REPOSITORY, ACCOUNT_REFERENCES, AUTHENTICATOR],
        },
        {
          provide: DeleteMyAccount,
          useFactory: (
            authenticator: Authenticator,
            accounts: AccountRepository,
            counters: AttemptCounterRepository,
            rateLimiter: RateLimiter,
            deleteAccount: DeleteAccount,
          ) => new DeleteMyAccount(authenticator, accounts, counters, rateLimiter, deleteAccount),
          inject: [
            AUTHENTICATOR,
            ACCOUNT_REPOSITORY,
            ATTEMPT_COUNTER_REPOSITORY,
            RATE_LIMITER,
            DeleteAccount,
          ],
        },
        {
          provide: ChangeAccountAccess,
          useFactory: (accounts: AccountRepository) => new ChangeAccountAccess(accounts),
          inject: [ACCOUNT_REPOSITORY],
        },
      ],
      // Other domains resolve the signed-in person and accounts through apps/api bridges.
      exports: [GetCurrentSession, GetAccounts, FindAccount, ChangeAccountAccess],
    };
  }
}
