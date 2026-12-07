import { Module } from '@nestjs/common';
import { DATABASE, type Database } from '@pilo/database';
import { RATE_LIMITER, type RateLimiter } from '@pilo/rate-limit';
import {
  ADMIN_REPOSITORY,
  ADMIN_APPLICATION_DIRECTORY,
  ADMIN_ROSTER,
  ADMIN_SESSION_REPOSITORY,
  ADMIN_SETUP_STORE,
  ADMIN_SIGN_IN_TOKEN_STORE,
  PASSWORD_HASHER,
  SECRET_TOKENS,
} from './application/admins.constants.js';
import type {
  AdminApplicationDirectory,
  AdminRepository,
  AdminRoster,
  AdminSessionRepository,
  AdminSetupStore,
  AdminSignInTokenStore,
  PasswordHasher,
  SecretTokens,
} from './application/admins.types.js';
import { AuthenticateAdminSession } from './application/authenticate-admin-session.js';
import { ChangeAdminRole } from './application/change-admin-role.js';
import { ChangeOwnPassword } from './application/change-own-password.js';
import { CompleteSetup } from './application/complete-setup.js';
import { CreateAdmin } from './application/create-admin.js';
import { GetSetupStatus } from './application/get-setup-status.js';
import { IssueSetupToken } from './application/issue-setup-token.js';
import { ListAdmins } from './application/list-admins.js';
import { RemoveAdmin } from './application/remove-admin.js';
import { ExchangeSignInToken } from './application/exchange-sign-in-token.js';
import { SignInAdmin } from './application/sign-in-admin.js';
import { SignOutAdmin } from './application/sign-out-admin.js';
import { PostgresAdminRepository } from './infrastructure/postgres-admin.repository.js';
import { PostgresAdminRoster } from './infrastructure/postgres-admin-roster.js';
import { PostgresAdminSessionRepository } from './infrastructure/postgres-admin-session.repository.js';
import { PostgresAdminSetupStore } from './infrastructure/postgres-admin-setup.store.js';
import { PostgresAdminSignInTokenStore } from './infrastructure/postgres-admin-sign-in-token.store.js';
import { RandomSecretTokens } from './infrastructure/random-secret-tokens.js';
import { ScryptPasswordHasher } from './infrastructure/scrypt-password-hasher.js';
import { AdminSessionController } from './presentation/http/admin-session.controller.js';
import { AdminsAdminController } from './presentation/http/admins-admin.controller.js';
import { ListOwnApplications } from './application/list-own-applications.js';
import { PostgresAdminApplicationDirectory } from './infrastructure/postgres-admin-application.directory.js';

// Use cases stay framework-free: they are wired here with factories.
@Module({
  controllers: [AdminSessionController, AdminsAdminController],
  providers: [
    {
      provide: ADMIN_REPOSITORY,
      useFactory: (db: Database) => new PostgresAdminRepository(db),
      inject: [DATABASE],
    },
    {
      provide: ADMIN_SESSION_REPOSITORY,
      useFactory: (db: Database) => new PostgresAdminSessionRepository(db),
      inject: [DATABASE],
    },
    {
      provide: ADMIN_SETUP_STORE,
      useFactory: (db: Database) => new PostgresAdminSetupStore(db),
      inject: [DATABASE],
    },
    {
      provide: ADMIN_SIGN_IN_TOKEN_STORE,
      useFactory: (db: Database) => new PostgresAdminSignInTokenStore(db),
      inject: [DATABASE],
    },
    {
      provide: ADMIN_ROSTER,
      useFactory: (db: Database) => new PostgresAdminRoster(db),
      inject: [DATABASE],
    },
    {
      provide: ADMIN_APPLICATION_DIRECTORY,
      useFactory: (db: Database) => new PostgresAdminApplicationDirectory(db),
      inject: [DATABASE],
    },
    {
      provide: ListOwnApplications,
      useFactory: (directory: AdminApplicationDirectory) => new ListOwnApplications(directory),
      inject: [ADMIN_APPLICATION_DIRECTORY],
    },
    { provide: PASSWORD_HASHER, useClass: ScryptPasswordHasher },
    {
      provide: ListAdmins,
      useFactory: (admins: AdminRepository) => new ListAdmins(admins),
      inject: [ADMIN_REPOSITORY],
    },
    {
      provide: CreateAdmin,
      useFactory: (admins: AdminRepository, passwords: PasswordHasher) =>
        new CreateAdmin(admins, passwords),
      inject: [ADMIN_REPOSITORY, PASSWORD_HASHER],
    },
    {
      provide: ChangeAdminRole,
      useFactory: (roster: AdminRoster) => new ChangeAdminRole(roster),
      inject: [ADMIN_ROSTER],
    },
    {
      provide: RemoveAdmin,
      useFactory: (roster: AdminRoster) => new RemoveAdmin(roster),
      inject: [ADMIN_ROSTER],
    },
    {
      provide: ChangeOwnPassword,
      useFactory: (
        admins: AdminRepository,
        sessions: AdminSessionRepository,
        passwords: PasswordHasher,
        rateLimiter: RateLimiter,
      ) => new ChangeOwnPassword(admins, sessions, passwords, rateLimiter),
      inject: [ADMIN_REPOSITORY, ADMIN_SESSION_REPOSITORY, PASSWORD_HASHER, RATE_LIMITER],
    },
    { provide: SECRET_TOKENS, useClass: RandomSecretTokens },
    {
      provide: GetSetupStatus,
      useFactory: (admins: AdminRepository) => new GetSetupStatus(admins),
      inject: [ADMIN_REPOSITORY],
    },
    {
      provide: IssueSetupToken,
      useFactory: (setup: AdminSetupStore, tokens: SecretTokens) =>
        new IssueSetupToken(setup, tokens),
      inject: [ADMIN_SETUP_STORE, SECRET_TOKENS],
    },
    {
      provide: CompleteSetup,
      useFactory: (
        admins: AdminRepository,
        setup: AdminSetupStore,
        sessions: AdminSessionRepository,
        passwords: PasswordHasher,
        tokens: SecretTokens,
        rateLimiter: RateLimiter,
      ) => new CompleteSetup(admins, setup, sessions, passwords, tokens, rateLimiter),
      inject: [
        ADMIN_REPOSITORY,
        ADMIN_SETUP_STORE,
        ADMIN_SESSION_REPOSITORY,
        PASSWORD_HASHER,
        SECRET_TOKENS,
        RATE_LIMITER,
      ],
    },
    {
      provide: SignInAdmin,
      useFactory: (
        admins: AdminRepository,
        sessions: AdminSessionRepository,
        passwords: PasswordHasher,
        tokens: SecretTokens,
        rateLimiter: RateLimiter,
      ) => new SignInAdmin(admins, sessions, passwords, tokens, rateLimiter),
      inject: [
        ADMIN_REPOSITORY,
        ADMIN_SESSION_REPOSITORY,
        PASSWORD_HASHER,
        SECRET_TOKENS,
        RATE_LIMITER,
      ],
    },
    {
      provide: ExchangeSignInToken,
      useFactory: (
        signInTokens: AdminSignInTokenStore,
        admins: AdminRepository,
        sessions: AdminSessionRepository,
        tokens: SecretTokens,
        rateLimiter: RateLimiter,
      ) => new ExchangeSignInToken(signInTokens, admins, sessions, tokens, rateLimiter),
      inject: [
        ADMIN_SIGN_IN_TOKEN_STORE,
        ADMIN_REPOSITORY,
        ADMIN_SESSION_REPOSITORY,
        SECRET_TOKENS,
        RATE_LIMITER,
      ],
    },
    {
      provide: SignOutAdmin,
      useFactory: (sessions: AdminSessionRepository, tokens: SecretTokens) =>
        new SignOutAdmin(sessions, tokens),
      inject: [ADMIN_SESSION_REPOSITORY, SECRET_TOKENS],
    },
    {
      provide: AuthenticateAdminSession,
      useFactory: (
        admins: AdminRepository,
        sessions: AdminSessionRepository,
        tokens: SecretTokens,
      ) => new AuthenticateAdminSession(admins, sessions, tokens),
      inject: [ADMIN_REPOSITORY, ADMIN_SESSION_REPOSITORY, SECRET_TOKENS],
    },
  ],
  exports: [AuthenticateAdminSession, IssueSetupToken, ListOwnApplications],
})
export class AdminsModule {}
