import { Module } from '@nestjs/common';
import { SECRET_CIPHER, type SecretCipher } from '@pilo/encryption';
import { JOB_QUEUE, type JobQueue } from '@pilo/jobs';
import { RATE_LIMITER, type RateLimiter } from '@pilo/rate-limit';
import { GetEmailSettings } from './application/get-email-settings.js';
import { GetEmailTemplate } from './application/get-email-template.js';
import { ListEmailTemplates } from './application/list-email-templates.js';
import {
  EMAIL_SETTINGS_REPOSITORY,
  EMAIL_TEMPLATE_REPOSITORY,
  EMAIL_TRANSPORT,
  OPERATOR_NOTIFICATION_PREFERENCES,
  SMTP_DESTINATIONS,
} from './application/notifications.constants.js';
import type {
  EmailSettingsRepository,
  EmailTemplateRepository,
  EmailTransport,
  OperatorNotificationPreferencesRepository,
  SmtpDestinations,
} from './application/notifications.types.js';
import { OperatorNotifications } from './application/operator-notifications.js';
import { PutEmailTemplate } from './application/put-email-template.js';
import { QueueEmail } from './application/queue-email.js';
import { ResetEmailTemplate } from './application/reset-email-template.js';
import { SendApplicationEmail } from './application/send-application-email.js';
import { SendTestEmail } from './application/send-test-email.js';
import { UpdateEmailSettings } from './application/update-email-settings.js';
import { notificationsInfrastructureProviders } from './notifications.providers.js';
import { ApplicationEmailsController } from './presentation/http/application-emails.controller.js';
import { EmailAdminController } from './presentation/http/email-admin.controller.js';
import { OperatorNotificationsController } from './presentation/http/operator-notifications.controller.js';

// API side: admin configuration and QueueEmail, the entry point other domains use (through
// ports wired in apps/api) to send emails.
@Module({
  controllers: [ApplicationEmailsController, EmailAdminController, OperatorNotificationsController],
  providers: [
    ...notificationsInfrastructureProviders(),
    {
      provide: GetEmailSettings,
      useFactory: (settings: EmailSettingsRepository) => new GetEmailSettings(settings),
      inject: [EMAIL_SETTINGS_REPOSITORY],
    },
    {
      provide: UpdateEmailSettings,
      useFactory: (
        settings: EmailSettingsRepository,
        cipher: SecretCipher,
        destinations: SmtpDestinations,
      ) => new UpdateEmailSettings(settings, cipher, destinations),
      inject: [EMAIL_SETTINGS_REPOSITORY, SECRET_CIPHER, SMTP_DESTINATIONS],
    },
    {
      provide: SendTestEmail,
      useFactory: (
        settings: EmailSettingsRepository,
        transport: EmailTransport,
        cipher: SecretCipher,
      ) => new SendTestEmail(settings, transport, cipher),
      inject: [EMAIL_SETTINGS_REPOSITORY, EMAIL_TRANSPORT, SECRET_CIPHER],
    },
    {
      provide: ListEmailTemplates,
      useFactory: (templates: EmailTemplateRepository) => new ListEmailTemplates(templates),
      inject: [EMAIL_TEMPLATE_REPOSITORY],
    },
    {
      provide: GetEmailTemplate,
      useFactory: (templates: EmailTemplateRepository) => new GetEmailTemplate(templates),
      inject: [EMAIL_TEMPLATE_REPOSITORY],
    },
    {
      provide: PutEmailTemplate,
      useFactory: (templates: EmailTemplateRepository) => new PutEmailTemplate(templates),
      inject: [EMAIL_TEMPLATE_REPOSITORY],
    },
    {
      provide: ResetEmailTemplate,
      useFactory: (templates: EmailTemplateRepository) => new ResetEmailTemplate(templates),
      inject: [EMAIL_TEMPLATE_REPOSITORY],
    },
    {
      provide: OperatorNotifications,
      useFactory: (preferences: OperatorNotificationPreferencesRepository) =>
        new OperatorNotifications(preferences),
      inject: [OPERATOR_NOTIFICATION_PREFERENCES],
    },
    {
      provide: SendApplicationEmail,
      useFactory: (
        settings: EmailSettingsRepository,
        jobs: JobQueue,
        cipher: SecretCipher,
        rateLimiter: RateLimiter,
      ) => new SendApplicationEmail(settings, jobs, cipher, rateLimiter),
      inject: [EMAIL_SETTINGS_REPOSITORY, JOB_QUEUE, SECRET_CIPHER, RATE_LIMITER],
    },
    {
      provide: QueueEmail,
      useFactory: (jobs: JobQueue, cipher: SecretCipher) => new QueueEmail(jobs, cipher),
      inject: [JOB_QUEUE, SECRET_CIPHER],
    },
  ],
  // GetEmailSettings: what the application calls itself in its emails, for apps/api (#432).
  exports: [QueueEmail, GetEmailSettings],
})
export class NotificationsModule {}
