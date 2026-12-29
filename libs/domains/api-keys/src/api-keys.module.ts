import { Module } from '@nestjs/common';
import { DATABASE, type Database } from '@pilo/database';
import {
  API_KEY_DATA_SCOPES,
  API_KEY_REPOSITORY,
  API_KEY_SECRETS,
} from './application/api-keys.constants.js';
import type {
  ApiKeyRepository,
  ApiKeySecrets,
  DataScopeDirectory,
} from './application/api-keys.types.js';
import { AuthenticateApiKey } from './application/authenticate-api-key.js';
import { CreateApiKey } from './application/create-api-key.js';
import { GetApiKey } from './application/get-api-key.js';
import { ListApiKeys } from './application/list-api-keys.js';
import { RevokeApiKey } from './application/revoke-api-key.js';
import { UpdateApiKey } from './application/update-api-key.js';
import { CryptoApiKeySecrets } from './infrastructure/crypto-api-key-secrets.js';
import { PostgresApiKeyRepository } from './infrastructure/postgres-api-key.repository.js';
import { ApiKeysAdminController } from './presentation/http/api-keys-admin.controller.js';

// Use cases stay framework-free: they are wired here with factories.
@Module({
  controllers: [ApiKeysAdminController],
  providers: [
    {
      provide: API_KEY_REPOSITORY,
      useFactory: (db: Database) => new PostgresApiKeyRepository(db),
      inject: [DATABASE],
    },
    { provide: API_KEY_SECRETS, useClass: CryptoApiKeySecrets },
    {
      provide: CreateApiKey,
      useFactory: (
        apiKeys: ApiKeyRepository,
        secrets: ApiKeySecrets,
        dataScopes: DataScopeDirectory,
      ) => new CreateApiKey(apiKeys, secrets, dataScopes),
      inject: [API_KEY_REPOSITORY, API_KEY_SECRETS, API_KEY_DATA_SCOPES],
    },
    {
      provide: ListApiKeys,
      useFactory: (apiKeys: ApiKeyRepository) => new ListApiKeys(apiKeys),
      inject: [API_KEY_REPOSITORY],
    },
    {
      provide: GetApiKey,
      useFactory: (apiKeys: ApiKeyRepository) => new GetApiKey(apiKeys),
      inject: [API_KEY_REPOSITORY],
    },
    {
      provide: UpdateApiKey,
      useFactory: (apiKeys: ApiKeyRepository, dataScopes: DataScopeDirectory) =>
        new UpdateApiKey(apiKeys, dataScopes),
      inject: [API_KEY_REPOSITORY, API_KEY_DATA_SCOPES],
    },
    {
      provide: RevokeApiKey,
      useFactory: (apiKeys: ApiKeyRepository) => new RevokeApiKey(apiKeys),
      inject: [API_KEY_REPOSITORY],
    },
    {
      provide: AuthenticateApiKey,
      useFactory: (apiKeys: ApiKeyRepository, secrets: ApiKeySecrets) =>
        new AuthenticateApiKey(apiKeys, secrets),
      inject: [API_KEY_REPOSITORY, API_KEY_SECRETS],
    },
  ],
  // apps/api authenticates runtime callers, and its bridges look keys up, through these.
  exports: [AuthenticateApiKey, GetApiKey],
})
export class ApiKeysModule {}
