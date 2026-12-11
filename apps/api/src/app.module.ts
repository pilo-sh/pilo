import { fileURLToPath } from 'node:url';
import { type DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { AdminsModule } from '@pilo/admins';
import { ApiKeysModule } from '@pilo/api-keys';
import { AUDIT_LOG_READER, AuditModule, PostgresAuditLogReader } from '@pilo/audit';
import type { ApiConfig } from '@pilo/config';
import { CatalogModule } from '@pilo/catalog';
import { ContactModule } from '@pilo/contact';
import { DataModule } from '@pilo/data';
import { DATABASE, type Database, DatabaseModule } from '@pilo/database';
import { EarlyAccessModule } from '@pilo/early-access';
import { EncryptionModule } from '@pilo/encryption';
import { IdentityModule } from '@pilo/identity';
import { JobsModule } from '@pilo/jobs';
import { NotificationsModule } from '@pilo/notifications';
import { OrganizationsModule } from '@pilo/organizations';
import { OutboundModule, outboundPolicyFor } from '@pilo/outbound';
import { ProjectsModule } from '@pilo/projects';
import { UsageModule } from '@pilo/usage';
import { BillingModule } from '@pilo/billing';
import { RateLimitModule } from '@pilo/rate-limit';
import { WebhooksModule } from '@pilo/webhooks';
import { AdminAuditInterceptor } from './admin-audit.interceptor.js';
import { AuditLogController } from './audit-log.controller.js';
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
import { ConsoleSettingsController } from './console-settings.controller.js';
import { ConsoleFiles } from './console-files.js';
import { InstanceAuthGuard } from './instance-auth.guard.js';
import { ApplicationScopeInterceptor } from './application-scope.interceptor.js';

// Composition root: wires infrastructure and domain modules, holds no business logic.
@Module({})
export class AppModule {
  static forRoot(config: ApiConfig, adminTrustPolicy: AdminTrustPolicy): DynamicModule {
    return {
      module: AppModule,
      imports: [
        DatabaseModule.forRoot(config.database),
        EncryptionModule.forRoot(config.encryptionKey),
        // What the destinations set by an application may reach: public addresses only when
        // the instance is operated (docs/SECURITY.md → Outbound connections).
        OutboundModule.forRoot(outboundPolicyFor(config.instanceMode)),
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
        BillingModule,
        WebhooksModule,
      ],
      // The console's catch-all route comes last.
      controllers: [
        HealthController,
        ...(config.apiDocsEnabled ? [ApiDocsController] : []),
        ConsoleController,
        ConsoleSettingsController,
        AuditLogController,
      ],
      providers: [
        { provide: API_CONFIG, useValue: config },
        ApiDocs,
        {
          provide: ConsoleFiles,
          useFactory: () =>
            new ConsoleFiles(
              fileURLToPath(CONSOLE_FILES_DIRECTORY),
              config.consoleHost,
              config.consolePlatformUrl,
            ),
        },
        AuthenticationFailures,
        // Reads the application's events with the business pool: the audit's own pool writes.
        {
          provide: AUDIT_LOG_READER,
          useFactory: (db: Database) => new PostgresAuditLogReader(db),
          inject: [DATABASE],
        },
        { provide: ADMIN_TRUST_POLICY, useValue: adminTrustPolicy },
        {
          provide: AdminTokenVerifier,
          useFactory: () => new AdminTokenVerifier(adminTrustPolicy, config.instanceId),
        },
        { provide: APP_GUARD, useClass: InstanceAuthGuard },
        { provide: APP_FILTER, useClass: ErrorEnvelopeFilter },
        // First: the audit interceptor and the handler both run for the request's application.
        { provide: APP_INTERCEPTOR, useClass: ApplicationScopeInterceptor },
        { provide: APP_INTERCEPTOR, useClass: AdminAuditInterceptor },
      ],
    };
  }
}
