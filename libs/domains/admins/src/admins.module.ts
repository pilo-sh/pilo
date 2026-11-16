import { Module } from '@nestjs/common';
import { DATABASE, type Database } from '@pilo-platform/database';
import { RATE_LIMITER, type RateLimiter } from '@pilo-platform/rate-limit';
import {
  ADMIN_REPOSITORY,
  ADMIN_SESSION_REPOSITORY,
  ADMIN_SETUP_STORE,
  PASSWORD_HASHER,
  SECRET_TOKENS,
} from './application/admins.constants.js';
import type {
  AdminRepository,
  AdminSessionRepository,
  AdminSetupStore,
  PasswordHasher,
  SecretTokens,
} from './application/admins.types.js';
import { AuthenticateAdminSession } from './application/authenticate-admin-session.js';
import { CompleteSetup } from './application/complete-setup.js';
import { GetSetupStatus } from './application/get-setup-status.js';
import { IssueSetupToken } from './application/issue-setup-token.js';
import { SignInAdmin } from './application/sign-in-admin.js';
import { SignOutAdmin } from './application/sign-out-admin.js';
import { PostgresAdminRepository } from './infrastructure/postgres-admin.repository.js';
import { PostgresAdminSessionRepository } from './infrastructure/postgres-admin-session.repository.js';
import { PostgresAdminSetupStore } from './infrastructure/postgres-admin-setup.store.js';
import { RandomSecretTokens } from './infrastructure/random-secret-tokens.js';
import { ScryptPasswordHasher } from './infrastructure/scrypt-password-hasher.js';
import { AdminSessionController } from './presentation/http/admin-session.controller.js';

// Use cases stay framework-free: they are wired here with factories.
@Module({
  controllers: [AdminSessionController],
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
    { provide: PASSWORD_HASHER, useClass: ScryptPasswordHasher },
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
  exports: [AuthenticateAdminSession, IssueSetupToken],
})
export class AdminsModule {}
