import { fileURLToPath } from 'node:url';
import { type DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { AdminsModule } from '@pilo-platform/admins';
import { ApiKeysModule } from '@pilo-platform/api-keys';
import { AuditModule } from '@pilo-platform/audit';
import type { ApiConfig } from '@pilo-platform/config';
import { CatalogModule } from '@pilo-platform/catalog';
import { ContactModule } from '@pilo-platform/contact';
import { DataModule } from '@pilo-platform/data';
import { DatabaseModule } from '@pilo-platform/database';
import { EarlyAccessModule } from '@pilo-platform/early-access';
import { EncryptionModule } from '@pilo-platform/encryption';
import { IdentityModule } from '@pilo-platform/identity';
import { JobsModule } from '@pilo-platform/jobs';
import { NotificationsModule } from '@pilo-platform/notifications';
import { OrganizationsModule } from '@pilo-platform/organizations';
import { ProjectsModule } from '@pilo-platform/projects';
import { UsageModule } from '@pilo-platform/usage';
import { BillingAdaptersModule, BillingModule } from '@pilo-platform/billing';
import { RateLimitModule } from '@pilo-platform/rate-limit';
import { AdminAuditInterceptor } from './admin-audit.interceptor.js';
import { AdminTokenVerifier } from './admin-token-verifier.js';
import { ApiDocs } from './api-docs.js';
import { ApiDocsController } from './api-docs.controller.js';
import { AuthenticationFailures } from './authentication-failures.js';
import { ADMIN_TRUST_POLICY, API_CONFIG, CONSOLE_FILES_DIRECTORY } from './api.constants.js';
import type { AdminTrustPolicy } from './api.types.js';
import { DomainBridgesModule } from './bridges/domain-bridges.module.js';
import { ErrorEnvelopeFilter } from './error-envelope.filter.js';
import { HealthController } from './health.controller.js';
import { ConsoleController } from './console.controller.js';
import { ConsoleFiles } from './console-files.js';
import { InstanceAuthGuard } from './instance-auth.guard.js';

// Composition root: wires infrastructure and domain modules, holds no business logic.
@Module({})
export class AppModule {
  static forRoot(config: ApiConfig, adminTrustPolicy: AdminTrustPolicy): DynamicModule {
    return {
      module: AppModule,
      imports: [
        DatabaseModule.forRoot(config.database),
        EncryptionModule.forRoot(config.encryptionKey),
        // The API only enqueues: jobs are consumed by apps/worker.
        JobsModule.forRoot({ ...config.jobs, role: 'producer' }),
        RateLimitModule,
        AuditModule.forRoot(config.database),
        DomainBridgesModule,
        ApiKeysModule,
        AdminsModule,
        IdentityModule.forRoot({ authSecret: config.authSecret }),
        EarlyAccessModule,
        ContactModule,
        NotificationsModule,
        OrganizationsModule,
        ProjectsModule,
        CatalogModule,
        UsageModule,
        DataModule,
        BillingAdaptersModule.forRoot(config.billingAdapters, config.workloadTls),
        BillingModule,
      ],
      // The console's catch-all route comes last.
      controllers: [
        HealthController,
        ...(config.apiDocsEnabled ? [ApiDocsController] : []),
        ConsoleController,
      ],
      providers: [
        { provide: API_CONFIG, useValue: config },
        ApiDocs,
        {
          provide: ConsoleFiles,
          useFactory: () =>
            new ConsoleFiles(fileURLToPath(CONSOLE_FILES_DIRECTORY), config.consoleHost),
        },
        AuthenticationFailures,
        { provide: ADMIN_TRUST_POLICY, useValue: adminTrustPolicy },
        {
          provide: AdminTokenVerifier,
          useFactory: () => new AdminTokenVerifier(adminTrustPolicy, config.instanceId),
        },
        { provide: APP_GUARD, useClass: InstanceAuthGuard },
        { provide: APP_FILTER, useClass: ErrorEnvelopeFilter },
        { provide: APP_INTERCEPTOR, useClass: AdminAuditInterceptor },
      ],
    };
  }
}
