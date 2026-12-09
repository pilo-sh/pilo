import { type DynamicModule, Module } from '@nestjs/common';
import type { WorkerConfig } from '@pilo/config';
import { DatabaseModule } from '@pilo/database';
import { EncryptionModule } from '@pilo/encryption';
import { JobsModule } from '@pilo/jobs';
import { NotificationsWorkerModule } from '@pilo/notifications';
import { OutboundModule, outboundPolicyFor } from '@pilo/outbound';
import { BillingWorkerModule } from '@pilo/billing';
import { CatalogWorkerModule } from '@pilo/catalog';
import { WebhooksWorkerModule } from '@pilo/webhooks';
import { WorkerBridgesModule } from './bridges/worker-bridges.module.js';
import { WorkerHealthServer } from './worker-health.server.js';
import { WORKER_HEALTH_PORT } from './worker.constants.js';

// Composition root of the worker process: infrastructure plus each domain's worker module,
// which registers its job consumers. No business logic, and no HTTP but its health when a port
// is given (#316).
@Module({})
export class WorkerModule {
  static forRoot(config: WorkerConfig, healthPort?: number): DynamicModule {
    return {
      module: WorkerModule,
      providers:
        healthPort === undefined
          ? []
          : [{ provide: WORKER_HEALTH_PORT, useValue: healthPort }, WorkerHealthServer],
      imports: [
        DatabaseModule.forRoot(config.database),
        EncryptionModule.forRoot(config.encryptionKey),
        // The worker is where most outbound connections are made: same policy as the API
        // (docs/SECURITY.md → Outbound connections).
        OutboundModule.forRoot(outboundPolicyFor(config.instanceMode)),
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
