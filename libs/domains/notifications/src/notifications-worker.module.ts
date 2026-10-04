import { Inject, Module, type OnApplicationBootstrap } from '@nestjs/common';
import { SECRET_CIPHER, type SecretCipher } from '@pilo-platform/encryption';
import { JOB_RUNNER, type JobRunner } from '@pilo-platform/jobs';
import { DeliverEmail } from './application/deliver-email.js';
import {
  DELIVER_EMAIL_JOB,
  EMAIL_SETTINGS_REPOSITORY,
  EMAIL_TEMPLATE_REPOSITORY,
  EMAIL_TRANSPORT,
} from './application/notifications.constants.js';
import type {
  EmailSettingsRepository,
  EmailTemplateRepository,
  EmailTransport,
} from './application/notifications.types.js';
import { notificationsInfrastructureProviders } from './notifications.providers.js';

// Worker side: consumes the email delivery jobs.
@Module({
  providers: [
    ...notificationsInfrastructureProviders(),
    {
      provide: DeliverEmail,
      useFactory: (
        settings: EmailSettingsRepository,
        templates: EmailTemplateRepository,
        transport: EmailTransport,
        cipher: SecretCipher,
      ) => new DeliverEmail(settings, templates, transport, cipher),
      inject: [
        EMAIL_SETTINGS_REPOSITORY,
        EMAIL_TEMPLATE_REPOSITORY,
        EMAIL_TRANSPORT,
        SECRET_CIPHER,
      ],
    },
  ],
})
export class NotificationsWorkerModule implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_RUNNER) private readonly runner: JobRunner,
    @Inject(DeliverEmail) private readonly deliverEmail: DeliverEmail,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.runner.work(DELIVER_EMAIL_JOB, (email) => this.deliverEmail.execute(email));
  }
}
