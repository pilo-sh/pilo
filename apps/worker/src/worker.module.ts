import { type DynamicModule, Module } from '@nestjs/common';
import type { WorkerConfig } from '@pilo-platform/config';
import { DatabaseModule } from '@pilo-platform/database';
import { EncryptionModule } from '@pilo-platform/encryption';
import { JobsModule } from '@pilo-platform/jobs';
import { NotificationsWorkerModule } from '@pilo-platform/notifications';
import { BillingAdaptersModule, BillingWorkerModule } from '@pilo-platform/billing';
import { CatalogWorkerModule } from '@pilo-platform/catalog';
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
        BillingAdaptersModule.forRoot(config.billingAdapters, config.workloadTls),
        BillingWorkerModule,
      ],
    };
  }
}
