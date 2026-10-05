import { Inject, Module, type OnApplicationBootstrap } from '@nestjs/common';
import { JOB_RUNNER, type JobRunner } from '@pilo-platform/jobs';
import {
  PROCESS_WEBHOOK_EVENT_JOB,
  WEBHOOK_EVENT_REPOSITORY,
} from './application/billing.constants.js';
import type { WebhookEventRepository } from './application/billing.types.js';
import { ProcessWebhookEvent } from './application/process-webhook-event.js';
import { billingInfrastructureProviders } from './billing.providers.js';

// Worker side: processes the webhook inbox. D1 registers no handler yet: events are ignored.
@Module({
  providers: [
    ...billingInfrastructureProviders(),
    {
      provide: ProcessWebhookEvent,
      useFactory: (events: WebhookEventRepository) => new ProcessWebhookEvent(events),
      inject: [WEBHOOK_EVENT_REPOSITORY],
    },
  ],
})
export class BillingWorkerModule implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_RUNNER) private readonly runner: JobRunner,
    @Inject(ProcessWebhookEvent) private readonly processEvent: ProcessWebhookEvent,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.runner.work(PROCESS_WEBHOOK_EVENT_JOB, (job) => this.processEvent.execute(job));
  }
}
