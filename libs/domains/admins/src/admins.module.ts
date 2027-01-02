import { Module } from '@nestjs/common';
import { DATABASE, type Database } from '@pilo/database';
import { RATE_LIMITER, type RateLimiter } from '@pilo/rate-limit';
import {
  ADMIN_REPOSITORY,
  ADMIN_APPLICATION_DIRECTORY,
  ADMIN_KEY_REPOSITORY,
  ADMIN_KEY_SECRETS,
  ADMIN_ROSTER,
  APPLICATION_GROUP_DIRECTORY,
  CURRENT_APPLICATION_GROUPING,
  ADMIN_SESSION_REPOSITORY,
  ADMIN_SETUP_STORE,
  ADMIN_SIGN_IN_TOKEN_STORE,
  PASSWORD_HASHER,
  PRINCIPAL_ROSTER,
  SECRET_TOKENS,
} from './application/admins.constants.js';
import type {
  AdminApplicationDirectory,
  AdminKeyRepository,
  AdminKeySecrets,
  AdminRepository,
  AdminRoster,
  AdminSessionRepository,
  AdminSetupStore,
  AdminSignInTokenStore,
  ApplicationGroupDirectory,
  CurrentApplicationGrouping,
  PasswordHasher,
  PrincipalRoster,
  SecretTokens,
} from './application/admins.types.js';
import { AuthenticateAdminKey } from './application/authenticate-admin-key.js';
import { AuthenticateAdminSession } from './application/authenticate-admin-session.js';
import { CreateAdminKey } from './application/create-admin-key.js';
import { ListAdminKeys } from './application/list-admin-keys.js';
import { RevokeAdminKey } from './application/revoke-admin-key.js';
import { CryptoAdminKeySecrets } from './infrastructure/crypto-admin-key-secrets.js';
import { PostgresAdminKeyRepository } from './infrastructure/postgres-admin-key.repository.js';
import { AdminKeysAdminController } from './presentation/http/admin-keys-admin.controller.js';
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
import { CreateApplication } from './application/create-application.js';
import { DeleteApplication } from './application/delete-application.js';
import { DeletePrincipal } from './application/delete-principal.js';
import { ListPrincipalApplications } from './application/list-principal-applications.js';
import { OpenPrincipalSession } from './application/open-principal-session.js';
import { RemovePrincipal } from './application/remove-principal.js';
import { SetPrincipalRole } from './application/set-principal-role.js';
import { UpdatePrincipal } from './application/update-principal.js';
import {
  APPLICATION_DATA_PURGER,
  APPLICATION_ROLE_SEEDER,
} from './infrastructure/admins.constants.js';
import type {
  ApplicationDataPurger,
  ApplicationRoleSeeder,
} from './infrastructure/admins.types.js';
import { PostgresPrincipalRoster } from './infrastructure/postgres-principal-roster.js';
import { OperatorController } from './presentation/http/operator.controller.js';
import { OperatorAdminKeysController } from './presentation/http/operator-admin-keys.controller.js';
import { adminKeyScopesFor } from './presentation/http/admin-key-scopes.js';
import { MakePrincipalAdminKey } from './application/make-principal-admin-key.js';
import { ListPrincipalAdminKeys } from './application/list-principal-admin-keys.js';
import { RevokePrincipalAdminKey } from './application/revoke-principal-admin-key.js';
import { RowLevelApplicationScope } from './infrastructure/row-level-application-scope.js';
import { OperatorGroupsController } from './presentation/http/operator-groups.controller.js';
import { DeleteApplicationGroup } from './application/delete-application-group.js';
import { GetApplicationGroup } from './application/get-application-group.js';
import { ListGroupPrincipals } from './application/list-group-principals.js';
import { MoveApplication } from './application/move-application.js';
import { CreateGroupedApplication } from './application/create-grouped-application.js';
import { PutApplicationGroup } from './application/put-application-group.js';
import { RemoveGroupPrincipal } from './application/remove-group-principal.js';
import { SetGroupPrincipalRole } from './application/set-group-principal-role.js';
import { PostgresApplicationGroupDirectory } from './infrastructure/postgres-application-group.directory.js';
import { PostgresCurrentApplicationGrouping } from './infrastructure/postgres-current-application-grouping.js';
import { PostgresAdminApplicationDirectory } from './infrastructure/postgres-admin-application.directory.js';

// Use cases stay framework-free: they are wired here with factories. APPLICATION_ROLE_SEEDER
// (organizations) and APPLICATION_DATA_PURGER (every domain's rows, the job queue) are provided by
// apps/api bridges.
@Module({
  controllers: [
    AdminSessionController,
    AdminsAdminController,
    AdminKeysAdminController,
    OperatorController,
    OperatorGroupsController,
    OperatorAdminKeysController,
  ],
  providers: [
    {
      provide: ADMIN_KEY_REPOSITORY,
      useFactory: (db: Database) => new PostgresAdminKeyRepository(db),
      inject: [DATABASE],
    },
    { provide: ADMIN_KEY_SECRETS, useClass: CryptoAdminKeySecrets },
    {
      provide: CreateAdminKey,
      useFactory: (keys: AdminKeyRepository, secrets: AdminKeySecrets) =>
        new CreateAdminKey(keys, secrets),
      inject: [ADMIN_KEY_REPOSITORY, ADMIN_KEY_SECRETS],
    },
    {
      provide: ListAdminKeys,
      useFactory: (keys: AdminKeyRepository, admins: AdminRepository) =>
        new ListAdminKeys(keys, admins),
      inject: [ADMIN_KEY_REPOSITORY, ADMIN_REPOSITORY],
    },
    {
      provide: RevokeAdminKey,
      useFactory: (keys: AdminKeyRepository) => new RevokeAdminKey(keys),
      inject: [ADMIN_KEY_REPOSITORY],
    },
    // Admin keys the operator makes for a principal (ADR-030).
    {
      provide: MakePrincipalAdminKey,
      useFactory: (roster: PrincipalRoster, create: CreateAdminKey, admins: AdminRepository) =>
        new MakePrincipalAdminKey(
          roster,
          new RowLevelApplicationScope(),
          create,
          adminKeyScopesFor,
          admins,
        ),
      inject: [PRINCIPAL_ROSTER, CreateAdminKey, ADMIN_REPOSITORY],
    },
    {
      provide: ListPrincipalAdminKeys,
      useFactory: (roster: PrincipalRoster, keys: AdminKeyRepository, admins: AdminRepository) =>
        new ListPrincipalAdminKeys(
          roster,
          new RowLevelApplicationScope(),
          keys,
          adminKeyScopesFor,
          admins,
        ),
      inject: [PRINCIPAL_ROSTER, ADMIN_KEY_REPOSITORY, ADMIN_REPOSITORY],
    },
    {
      provide: RevokePrincipalAdminKey,
      useFactory: (keys: AdminKeyRepository) =>
        new RevokePrincipalAdminKey(keys, new RowLevelApplicationScope()),
      inject: [ADMIN_KEY_REPOSITORY],
    },
    {
      provide: AuthenticateAdminKey,
      useFactory: (
        keys: AdminKeyRepository,
        secrets: AdminKeySecrets,
        applications: AdminApplicationDirectory,
      ) => new AuthenticateAdminKey(keys, secrets, applications),
      inject: [ADMIN_KEY_REPOSITORY, ADMIN_KEY_SECRETS, ADMIN_APPLICATION_DIRECTORY],
    },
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
    {
      provide: PRINCIPAL_ROSTER,
      useFactory: (db: Database, roles: ApplicationRoleSeeder, data: ApplicationDataPurger) =>
        new PostgresPrincipalRoster(db, roles, data),
      inject: [DATABASE, APPLICATION_ROLE_SEEDER, APPLICATION_DATA_PURGER],
    },
    {
      provide: APPLICATION_GROUP_DIRECTORY,
      useFactory: (db: Database) => new PostgresApplicationGroupDirectory(db),
      inject: [DATABASE],
    },
    {
      provide: CURRENT_APPLICATION_GROUPING,
      useFactory: (db: Database) => new PostgresCurrentApplicationGrouping(db),
      inject: [DATABASE],
    },
    {
      provide: PutApplicationGroup,
      useFactory: (roster: PrincipalRoster) => new PutApplicationGroup(roster),
      inject: [PRINCIPAL_ROSTER],
    },
    {
      provide: GetApplicationGroup,
      useFactory: (groups: ApplicationGroupDirectory) => new GetApplicationGroup(groups),
      inject: [APPLICATION_GROUP_DIRECTORY],
    },
    {
      provide: ListGroupPrincipals,
      useFactory: (groups: ApplicationGroupDirectory) => new ListGroupPrincipals(groups),
      inject: [APPLICATION_GROUP_DIRECTORY],
    },
    {
      provide: DeleteApplicationGroup,
      useFactory: (roster: PrincipalRoster) => new DeleteApplicationGroup(roster),
      inject: [PRINCIPAL_ROSTER],
    },
    {
      provide: SetGroupPrincipalRole,
      useFactory: (roster: PrincipalRoster) => new SetGroupPrincipalRole(roster),
      inject: [PRINCIPAL_ROSTER],
    },
    {
      provide: RemoveGroupPrincipal,
      useFactory: (roster: PrincipalRoster) => new RemoveGroupPrincipal(roster),
      inject: [PRINCIPAL_ROSTER],
    },
    {
      provide: CreateGroupedApplication,
      useFactory: (roster: PrincipalRoster) => new CreateGroupedApplication(roster),
      inject: [PRINCIPAL_ROSTER],
    },
    {
      provide: MoveApplication,
      useFactory: (roster: PrincipalRoster) => new MoveApplication(roster),
      inject: [PRINCIPAL_ROSTER],
    },
    {
      provide: DeleteApplication,
      useFactory: (roster: PrincipalRoster) => new DeleteApplication(roster),
      inject: [PRINCIPAL_ROSTER],
    },
    {
      provide: CreateApplication,
      useFactory: (roster: PrincipalRoster) => new CreateApplication(roster),
      inject: [PRINCIPAL_ROSTER],
    },
    {
      provide: ListPrincipalApplications,
      useFactory: (roster: PrincipalRoster) => new ListPrincipalApplications(roster),
      inject: [PRINCIPAL_ROSTER],
    },
    {
      provide: SetPrincipalRole,
      useFactory: (roster: PrincipalRoster) => new SetPrincipalRole(roster),
      inject: [PRINCIPAL_ROSTER],
    },
    {
      provide: RemovePrincipal,
      useFactory: (roster: PrincipalRoster) => new RemovePrincipal(roster),
      inject: [PRINCIPAL_ROSTER],
    },
    {
      provide: UpdatePrincipal,
      useFactory: (roster: PrincipalRoster) => new UpdatePrincipal(roster),
      inject: [PRINCIPAL_ROSTER],
    },
    {
      provide: DeletePrincipal,
      useFactory: (roster: PrincipalRoster) => new DeletePrincipal(roster),
      inject: [PRINCIPAL_ROSTER],
    },
    {
      provide: OpenPrincipalSession,
      useFactory: (
        roster: PrincipalRoster,
        signInTokens: AdminSignInTokenStore,
        tokens: SecretTokens,
      ) => new OpenPrincipalSession(roster, signInTokens, tokens),
      inject: [PRINCIPAL_ROSTER, ADMIN_SIGN_IN_TOKEN_STORE, SECRET_TOKENS],
    },
    { provide: PASSWORD_HASHER, useClass: ScryptPasswordHasher },
    {
      provide: ListAdmins,
      useFactory: (admins: AdminRepository) => new ListAdmins(admins),
      inject: [ADMIN_REPOSITORY],
    },
    {
      provide: CreateAdmin,
      useFactory: (
        admins: AdminRepository,
        passwords: PasswordHasher,
        grouping: CurrentApplicationGrouping,
      ) => new CreateAdmin(admins, passwords, undefined, grouping),
      inject: [ADMIN_REPOSITORY, PASSWORD_HASHER, CURRENT_APPLICATION_GROUPING],
    },
    {
      provide: ChangeAdminRole,
      useFactory: (roster: AdminRoster, grouping: CurrentApplicationGrouping) =>
        new ChangeAdminRole(roster, undefined, grouping),
      inject: [ADMIN_ROSTER, CURRENT_APPLICATION_GROUPING],
    },
    {
      provide: RemoveAdmin,
      useFactory: (roster: AdminRoster, grouping: CurrentApplicationGrouping) =>
        new RemoveAdmin(roster, grouping),
      inject: [ADMIN_ROSTER, CURRENT_APPLICATION_GROUPING],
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
  exports: [AuthenticateAdminKey, AuthenticateAdminSession, IssueSetupToken, ListOwnApplications],
})
export class AdminsModule {}
