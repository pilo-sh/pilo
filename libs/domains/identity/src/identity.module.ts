import { type DynamicModule, Module } from '@nestjs/common';
import { DATABASE, type Database } from '@pilo-platform/database';
import { generateId } from '@pilo-platform/ids';
import { RATE_LIMITER, type RateLimiter } from '@pilo-platform/rate-limit';
import { ChangeAccountAccess } from './application/change-account-access.js';
import { CheckEmail } from './application/check-email.js';
import { CompletePasswordReset } from './application/complete-password-reset.js';
import { FindAccount } from './application/find-account.js';
import { GetCurrentSession } from './application/get-current-session.js';
import { GetIdentitySettings } from './application/get-identity-settings.js';
import { InspectPasswordReset } from './application/inspect-password-reset.js';
import {
  ACCOUNT_REPOSITORY,
  ATTEMPT_COUNTER_REPOSITORY,
  AUTHENTICATOR,
  BETTER_AUTH,
  IDENTITY_EMAIL_NOTIFIER,
  IDENTITY_OPTIONS,
  IDENTITY_SETTINGS_REPOSITORY,
} from './application/identity.constants.js';
import type {
  AccountRepository,
  AttemptCounterRepository,
  Authenticator,
  IdentityEmailNotifier,
  IdentitySettingsRepository,
} from './application/identity.types.js';
import { RequestPasswordReset } from './application/request-password-reset.js';
import { ResendVerificationCode } from './application/resend-verification-code.js';
import { SignIn } from './application/sign-in.js';
import { SignOut } from './application/sign-out.js';
import { SignUp } from './application/sign-up.js';
import { UpdateIdentitySettings } from './application/update-identity-settings.js';
import { UpdateMyProfile } from './application/update-my-profile.js';
import { VerifySignUpCode } from './application/verify-sign-up-code.js';
import {
  ID_PREFIXES,
  PASSWORD_RESET_TTL_SECONDS,
  VERIFICATION_CODE_TTL_SECONDS,
} from './domain/identity.constants.js';
import type { IdentityModuleOptions } from './domain/identity.types.js';
import { createBetterAuth } from './infrastructure/better-auth.js';
import { BetterAuthAuthenticator } from './infrastructure/better-auth-authenticator.js';
import type { BetterAuthInstance } from './infrastructure/identity.types.js';
import { PostgresAccountRepository } from './infrastructure/postgres-account.repository.js';
import { PostgresAttemptCounterRepository } from './infrastructure/postgres-attempt-counter.repository.js';
import { PostgresIdentitySettingsRepository } from './infrastructure/postgres-identity-settings.repository.js';
import { AuthController } from './presentation/http/auth.controller.js';
import { IdentityAdminController } from './presentation/http/identity-admin.controller.js';
import { MeController } from './presentation/http/me.controller.js';

function idFor(model: string): string {
  return generateId(ID_PREFIXES[model as keyof typeof ID_PREFIXES] ?? 'id');
}

// Use cases stay framework-free: they are wired here with factories. IDENTITY_EMAIL_NOTIFIER
// is provided globally by apps/api.
@Module({})
export class IdentityModule {
  static forRoot(options: IdentityModuleOptions): DynamicModule {
    return {
      module: IdentityModule,
      controllers: [AuthController, MeController, IdentityAdminController],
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
          provide: BETTER_AUTH,
          useFactory: (
            db: Database,
            moduleOptions: IdentityModuleOptions,
            accounts: AccountRepository,
            settings: IdentitySettingsRepository,
            notifier: IdentityEmailNotifier,
          ) =>
            createBetterAuth(db, {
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
            }),
          inject: [
            DATABASE,
            IDENTITY_OPTIONS,
            ACCOUNT_REPOSITORY,
            IDENTITY_SETTINGS_REPOSITORY,
            IDENTITY_EMAIL_NOTIFIER,
          ],
        },
        {
          provide: AUTHENTICATOR,
          useFactory: (auth: BetterAuthInstance) => new BetterAuthAuthenticator(auth),
          inject: [BETTER_AUTH],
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
            settings: IdentitySettingsRepository,
            rateLimiter: RateLimiter,
          ) => new SignUp(authenticator, accounts, settings, rateLimiter),
          inject: [AUTHENTICATOR, ACCOUNT_REPOSITORY, IDENTITY_SETTINGS_REPOSITORY, RATE_LIMITER],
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
          ) => new VerifySignUpCode(authenticator, accounts, counters, rateLimiter),
          inject: [AUTHENTICATOR, ACCOUNT_REPOSITORY, ATTEMPT_COUNTER_REPOSITORY, RATE_LIMITER],
        },
        {
          provide: SignIn,
          useFactory: (
            authenticator: Authenticator,
            accounts: AccountRepository,
            counters: AttemptCounterRepository,
            rateLimiter: RateLimiter,
          ) => new SignIn(authenticator, accounts, counters, rateLimiter),
          inject: [AUTHENTICATOR, ACCOUNT_REPOSITORY, ATTEMPT_COUNTER_REPOSITORY, RATE_LIMITER],
        },
        {
          provide: SignOut,
          useFactory: (authenticator: Authenticator) => new SignOut(authenticator),
          inject: [AUTHENTICATOR],
        },
        {
          provide: GetCurrentSession,
          useFactory: (authenticator: Authenticator, accounts: AccountRepository) =>
            new GetCurrentSession(authenticator, accounts),
          inject: [AUTHENTICATOR, ACCOUNT_REPOSITORY],
        },
        {
          provide: UpdateMyProfile,
          useFactory: (authenticator: Authenticator, accounts: AccountRepository) =>
            new UpdateMyProfile(authenticator, accounts),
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
          ) => new CompletePasswordReset(authenticator, accounts, counters, rateLimiter),
          inject: [AUTHENTICATOR, ACCOUNT_REPOSITORY, ATTEMPT_COUNTER_REPOSITORY, RATE_LIMITER],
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
          provide: ChangeAccountAccess,
          useFactory: (accounts: AccountRepository) => new ChangeAccountAccess(accounts),
          inject: [ACCOUNT_REPOSITORY],
        },
      ],
      // Other domains will resolve the signed-in person through apps/api bridges.
      exports: [GetCurrentSession],
    };
  }
}
