import { Module } from '@nestjs/common';
import { DATABASE, type Database } from '@pilo/database';
import { SECRET_CIPHER, type SecretCipher } from '@pilo/encryption';
import { ManageWebhookEndpoints } from './application/manage-webhook-endpoints.js';
import { ManageWebhookSettings } from './application/manage-webhook-settings.js';
import {
  WEBHOOK_ENDPOINT_REPOSITORY,
  WEBHOOK_SETTINGS_REPOSITORY,
} from './application/webhooks.constants.js';
import type {
  WebhookEndpointRepository,
  WebhookSettingsRepository,
} from './application/webhooks.types.js';
import { PostgresWebhookEndpointRepository } from './infrastructure/postgres-webhook-endpoint.repository.js';
import { PostgresWebhookSettingsRepository } from './infrastructure/postgres-webhook-settings.repository.js';
import { WebhooksAdminController } from './presentation/http/webhooks-admin.controller.js';

// Outbound events (ADR-018): the endpoints the admin registers and their settings.
@Module({
  controllers: [WebhooksAdminController],
  providers: [
    {
      provide: WEBHOOK_ENDPOINT_REPOSITORY,
      useFactory: (db: Database) => new PostgresWebhookEndpointRepository(db),
      inject: [DATABASE],
    },
    {
      provide: WEBHOOK_SETTINGS_REPOSITORY,
      useFactory: (db: Database) => new PostgresWebhookSettingsRepository(db),
      inject: [DATABASE],
    },
    {
      provide: ManageWebhookEndpoints,
      useFactory: (
        endpoints: WebhookEndpointRepository,
        settings: WebhookSettingsRepository,
        cipher: SecretCipher,
      ) => new ManageWebhookEndpoints(endpoints, settings, cipher),
      inject: [WEBHOOK_ENDPOINT_REPOSITORY, WEBHOOK_SETTINGS_REPOSITORY, SECRET_CIPHER],
    },
    {
      provide: ManageWebhookSettings,
      useFactory: (settings: WebhookSettingsRepository) => new ManageWebhookSettings(settings),
      inject: [WEBHOOK_SETTINGS_REPOSITORY],
    },
  ],
})
export class WebhooksModule {}
