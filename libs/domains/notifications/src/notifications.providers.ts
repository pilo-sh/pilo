import type { Provider } from '@nestjs/common';
import { DATABASE, type Database } from '@pilo-platform/database';
import {
  EMAIL_SETTINGS_REPOSITORY,
  EMAIL_TEMPLATE_REPOSITORY,
  EMAIL_TRANSPORT,
} from './application/notifications.constants.js';
import { NodemailerEmailTransport } from './infrastructure/nodemailer-email-transport.js';
import { PostgresEmailSettingsRepository } from './infrastructure/postgres-email-settings.repository.js';
import { PostgresEmailTemplateRepository } from './infrastructure/postgres-email-template.repository.js';

// Adapters shared by the API module and the worker module.
export function notificationsInfrastructureProviders(): Provider[] {
  return [
    {
      provide: EMAIL_SETTINGS_REPOSITORY,
      useFactory: (db: Database) => new PostgresEmailSettingsRepository(db),
      inject: [DATABASE],
    },
    {
      provide: EMAIL_TEMPLATE_REPOSITORY,
      useFactory: (db: Database) => new PostgresEmailTemplateRepository(db),
      inject: [DATABASE],
    },
    { provide: EMAIL_TRANSPORT, useClass: NodemailerEmailTransport },
  ];
}
