import { type DynamicModule, Module } from '@nestjs/common';
import type { WorkerConfig } from '@pilo/config';
import { DatabaseModule } from '@pilo/database';
import { EncryptionModule } from '@pilo/encryption';
import { JobsModule } from '@pilo/jobs';
import { NotificationsWorkerModule } from '@pilo/notifications';
import { BillingWorkerModule } from '@pilo/billing';
import { CatalogWorkerModule } from '@pilo/catalog';
import { WebhooksWorkerModule } from '@pilo/webhooks';
import { WorkerBridgesModule } from './bridges/worker-bridges.module.js';

// Composition root of the worker process: infrastructure plus each domain's worker module,
// which registers its job consumers. No HTTP, no business logic.
@Module({})
export class WorkerModule {
  static forRoot(config: WorkerConfig): DynamicModule {
    return {
      module: WorkerModule,
      imports: [
        DatabaseModule.forRoot(config.database),
        EncryptionModule.forRoot(config.encryptionKey),
        JobsModule.forRoot({ ...config.jobs, role: 'worker' }),
        NotificationsWorkerModule,
        CatalogWorkerModule,
        WorkerBridgesModule,
        BillingWorkerModule,
        WebhooksWorkerModule,
      ],
    };
  }
}
