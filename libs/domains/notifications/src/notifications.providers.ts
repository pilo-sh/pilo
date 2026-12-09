import type { Provider } from '@nestjs/common';
import { DATABASE, type Database } from '@pilo/database';
import { OUTBOUND_GATE, type OutboundGate } from '@pilo/outbound';
import {
  EMAIL_SETTINGS_REPOSITORY,
  EMAIL_TEMPLATE_REPOSITORY,
  EMAIL_TRANSPORT,
  SMTP_DESTINATIONS,
} from './application/notifications.constants.js';
import { GatedSmtpDestinations } from './infrastructure/gated-smtp-destinations.js';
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
    {
      provide: GatedSmtpDestinations,
      useFactory: (gate: OutboundGate) => new GatedSmtpDestinations(gate),
      inject: [OUTBOUND_GATE],
    },
    { provide: SMTP_DESTINATIONS, useExisting: GatedSmtpDestinations },
    {
      provide: EMAIL_TRANSPORT,
      useFactory: (destinations: GatedSmtpDestinations) =>
        new NodemailerEmailTransport(destinations),
      inject: [GatedSmtpDestinations],
    },
  ];
}
