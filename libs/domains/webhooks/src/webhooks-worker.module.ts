import {
  Inject,
  Logger,
  Module,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { DATABASE, type Database, forEachApplication } from '@pilo/database';
import { SECRET_CIPHER, type SecretCipher } from '@pilo/encryption';
import { OUTBOUND_GATE, type OutboundGate } from '@pilo/outbound';
import { JOB_QUEUE, JOB_RUNNER, type JobQueue, type JobRunner } from '@pilo/jobs';
import { safeErrorMessage } from '@pilo/redaction';
import { DeliverWebhook } from './application/deliver-webhook.js';
import { RunWebhookTick } from './application/run-webhook-tick.js';
import {
  DELIVER_WEBHOOK_JOB,
  WEBHOOK_DELIVERY_STORE,
  WEBHOOK_DISPATCH_STORE,
  WEBHOOK_SETTINGS_REPOSITORY,
  WEBHOOK_TICK_INTERVAL_MS,
  WEBHOOK_TRANSPORT,
} from './application/webhooks.constants.js';
import type {
  WebhookDeliveryStore,
  WebhookDispatchStore,
  WebhookSettingsRepository,
  WebhookTransport,
} from './application/webhooks.types.js';
import { NodeWebhookTransport } from './infrastructure/node-webhook-transport.js';
import { PostgresWebhookDeliveryStore } from './infrastructure/postgres-webhook-delivery.store.js';
import { GatedWebhookSettings } from './infrastructure/gated-webhook-settings.js';
import { PostgresWebhookSettingsRepository } from './infrastructure/postgres-webhook-settings.repository.js';

// Worker side of outbound events (ADR-018 § 3): a tick every few seconds fans the outbox out
// and claims due deliveries; one job per delivery attempt.
@Module({
  providers: [
    {
      provide: WEBHOOK_DISPATCH_STORE,
      useFactory: (db: Database) => new PostgresWebhookDeliveryStore(db),
      inject: [DATABASE],
    },
    { provide: WEBHOOK_DELIVERY_STORE, useExisting: WEBHOOK_DISPATCH_STORE },
    {
      provide: WEBHOOK_SETTINGS_REPOSITORY,
      useFactory: (db: Database, gate: OutboundGate) =>
        new GatedWebhookSettings(new PostgresWebhookSettingsRepository(db), gate),
      inject: [DATABASE, OUTBOUND_GATE],
    },
    {
      provide: WEBHOOK_TRANSPORT,
      useFactory: (gate: OutboundGate) => new NodeWebhookTransport(gate),
      inject: [OUTBOUND_GATE],
    },
    {
      provide: RunWebhookTick,
      useFactory: (store: WebhookDispatchStore, queue: JobQueue) =>
        new RunWebhookTick(store, queue),
      inject: [WEBHOOK_DISPATCH_STORE, JOB_QUEUE],
    },
    {
      provide: DeliverWebhook,
      useFactory: (
        deliveries: WebhookDeliveryStore,
        settings: WebhookSettingsRepository,
        cipher: SecretCipher,
        transport: WebhookTransport,
      ) => new DeliverWebhook({ deliveries, settings, cipher, transport }),
      inject: [
        WEBHOOK_DELIVERY_STORE,
        WEBHOOK_SETTINGS_REPOSITORY,
        SECRET_CIPHER,
        WEBHOOK_TRANSPORT,
      ],
    },
  ],
})
export class WebhooksWorkerModule implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(WebhooksWorkerModule.name);
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<void> | undefined;

  constructor(
    @Inject(JOB_RUNNER) private readonly runner: JobRunner,
    @Inject(RunWebhookTick) private readonly tick: RunWebhookTick,
    @Inject(DeliverWebhook) private readonly deliver: DeliverWebhook,
    @Inject(DATABASE) private readonly db: Database,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.runner.work(DELIVER_WEBHOOK_JOB, (job) => this.deliver.execute(job));
    this.timer = setInterval(() => this.runTick(), WEBHOOK_TICK_INTERVAL_MS);
    this.timer.unref();
  }

  async onApplicationShutdown(): Promise<void> {
    clearInterval(this.timer);
    await this.running;
  }

  // One tick at a time per worker; a failed tick is logged and the next one tries again.
  private runTick(): void {
    if (this.running) {
      return;
    }
    // Each application's deliveries, in its scope (#324).
    this.running = forEachApplication(this.db, () => this.tick.execute())
      .then((failed) => {
        for (const { applicationId, error } of failed) {
          this.logger.error({
            message: 'Webhook tick failed for an application',
            applicationId,
            error: safeErrorMessage(error),
          });
        }
      })
      .catch((error: unknown) => {
        this.logger.error({ message: 'Webhook tick failed', error: safeErrorMessage(error) });
      })
      .finally(() => {
        this.running = undefined;
      });
  }
}
