import { Module } from '@nestjs/common';
import { DATABASE, type Database } from '@pilo/database';
import { SECRET_CIPHER, type SecretCipher } from '@pilo/encryption';
import { OUTBOUND_GATE, type OutboundGate } from '@pilo/outbound';
import { ManageWebhookEndpoints } from './application/manage-webhook-endpoints.js';
import { ManageWebhookSettings } from './application/manage-webhook-settings.js';
import { WebhookDeliveryLog } from './application/webhook-delivery-log.js';
import {
  WEBHOOK_DELIVERY_LOG_STORE,
  WEBHOOK_ENDPOINT_REPOSITORY,
  WEBHOOK_SETTINGS_REPOSITORY,
} from './application/webhooks.constants.js';
import type {
  WebhookDeliveryLogStore,
  WebhookEndpointRepository,
  WebhookSettingsRepository,
} from './application/webhooks.types.js';
import { PostgresWebhookDeliveryLog } from './infrastructure/postgres-webhook-delivery-log.js';
import { PostgresWebhookEndpointRepository } from './infrastructure/postgres-webhook-endpoint.repository.js';
import { GatedWebhookSettings } from './infrastructure/gated-webhook-settings.js';
import { PostgresWebhookSettingsRepository } from './infrastructure/postgres-webhook-settings.repository.js';
import { WebhooksAdminController } from './presentation/http/webhooks-admin.controller.js';

// Outbound events (ADR-018): the endpoints the admin registers, their settings and the
// delivery log.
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
      useFactory: (db: Database, gate: OutboundGate) =>
        new GatedWebhookSettings(new PostgresWebhookSettingsRepository(db), gate),
      inject: [DATABASE, OUTBOUND_GATE],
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
      provide: WEBHOOK_DELIVERY_LOG_STORE,
      useFactory: (db: Database) => new PostgresWebhookDeliveryLog(db),
      inject: [DATABASE],
    },
    {
      provide: WebhookDeliveryLog,
      useFactory: (log: WebhookDeliveryLogStore, endpoints: WebhookEndpointRepository) =>
        new WebhookDeliveryLog(log, endpoints),
      inject: [WEBHOOK_DELIVERY_LOG_STORE, WEBHOOK_ENDPOINT_REPOSITORY],
    },
    {
      provide: ManageWebhookSettings,
      useFactory: (settings: WebhookSettingsRepository) => new ManageWebhookSettings(settings),
      inject: [WEBHOOK_SETTINGS_REPOSITORY],
    },
  ],
})
export class WebhooksModule {}
