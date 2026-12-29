import {
  Inject,
  Logger,
  Module,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { DATABASE, type Database, forEachApplication } from '@pilo/database';
import { SECRET_CIPHER, type SecretCipher } from '@pilo/encryption';
import { JOB_QUEUE, JOB_RUNNER, type JobQueue, type JobRunner } from '@pilo/jobs';
import { safeErrorMessage } from '@pilo/redaction';
import { DeliverApplicationEmail } from './application/deliver-application-email.js';
import { DeliverEmail } from './application/deliver-email.js';
import {
  DELIVER_APPLICATION_EMAIL_JOB,
  DELIVER_EMAIL_JOB,
  EMAIL_SETTINGS_REPOSITORY,
  EMAIL_TEMPLATE_REPOSITORY,
  EMAIL_TRANSPORT,
  OPERATOR_EVENT_DETAILS,
  OPERATOR_EVENT_FEED,
  OPERATOR_NOTIFICATION_CURSOR,
  OPERATOR_NOTIFICATION_PREFERENCES,
  OPERATOR_NOTIFICATION_TICK_MS,
  OPERATOR_RECIPIENTS,
} from './application/notifications.constants.js';
import type {
  EmailSettingsRepository,
  EmailTemplateRepository,
  EmailTransport,
  OperatorEventDetails,
  OperatorEventFeed,
  OperatorNotificationCursorStore,
  OperatorNotificationPreferencesRepository,
  OperatorRecipients,
} from './application/notifications.types.js';
import { NotifyOperators } from './application/notify-operators.js';
import { QueueEmail } from './application/queue-email.js';
import { notificationsInfrastructureProviders } from './notifications.providers.js';

// Worker side: consumes the email delivery jobs, and tells the admins who asked about the sales
// events (#544) on a tick, application by application. The feed, the recipients and the details
// come from other domains, through the worker's bridges.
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
    {
      provide: DeliverApplicationEmail,
      useFactory: (
        settings: EmailSettingsRepository,
        transport: EmailTransport,
        cipher: SecretCipher,
      ) => new DeliverApplicationEmail(settings, transport, cipher),
      inject: [EMAIL_SETTINGS_REPOSITORY, EMAIL_TRANSPORT, SECRET_CIPHER],
    },
    {
      provide: NotifyOperators,
      useFactory: (
        feed: OperatorEventFeed,
        cursor: OperatorNotificationCursorStore,
        preferences: OperatorNotificationPreferencesRepository,
        recipients: OperatorRecipients,
        details: OperatorEventDetails,
        settings: EmailSettingsRepository,
        jobs: JobQueue,
        cipher: SecretCipher,
      ) =>
        new NotifyOperators({
          feed,
          cursor,
          preferences,
          recipients,
          details,
          settings,
          queueEmail: new QueueEmail(jobs, cipher),
        }),
      inject: [
        OPERATOR_EVENT_FEED,
        OPERATOR_NOTIFICATION_CURSOR,
        OPERATOR_NOTIFICATION_PREFERENCES,
        OPERATOR_RECIPIENTS,
        OPERATOR_EVENT_DETAILS,
        EMAIL_SETTINGS_REPOSITORY,
        JOB_QUEUE,
        SECRET_CIPHER,
      ],
    },
  ],
})
export class NotificationsWorkerModule implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(NotificationsWorkerModule.name);
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<void> | undefined;

  constructor(
    @Inject(JOB_RUNNER) private readonly runner: JobRunner,
    @Inject(DeliverEmail) private readonly deliverEmail: DeliverEmail,
    @Inject(DeliverApplicationEmail)
    private readonly deliverApplicationEmail: DeliverApplicationEmail,
    @Inject(NotifyOperators) private readonly notifyOperators: NotifyOperators,
    @Inject(DATABASE) private readonly db: Database,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.runner.work(DELIVER_EMAIL_JOB, (email) => this.deliverEmail.execute(email));
    await this.runner.work(DELIVER_APPLICATION_EMAIL_JOB, (email) =>
      this.deliverApplicationEmail.execute(email),
    );
    this.timer = setInterval(() => this.runTick(), OPERATOR_NOTIFICATION_TICK_MS);
    this.timer.unref();
  }

  async onApplicationShutdown(): Promise<void> {
    clearInterval(this.timer);
    await this.running;
  }

  // One tick at a time per worker; a failed one is logged and the next one tries again.
  private runTick(): void {
    if (this.running) {
      return;
    }
    this.running = forEachApplication(this.db, () => this.notifyOperators.execute())
      .then((failed) => {
        for (const { applicationId, error } of failed) {
          this.logger.error({
            message: 'Operator notifications failed for an application',
            applicationId,
            error: safeErrorMessage(error),
          });
        }
      })
      .catch((error: unknown) => {
        this.logger.error({
          message: 'Operator notifications failed',
          error: safeErrorMessage(error),
        });
      })
      .finally(() => {
        this.running = undefined;
      });
  }
}
