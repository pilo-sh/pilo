import { type DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import type { ApiConfig } from '@pilo-platform/config';
import { ContactModule } from '@pilo-platform/contact';
import { DatabaseModule } from '@pilo-platform/database';
import { EarlyAccessModule } from '@pilo-platform/early-access';
import { RateLimitModule } from '@pilo-platform/rate-limit';
import { API_CONFIG } from './api.constants.js';
import { ErrorEnvelopeFilter } from './error-envelope.filter.js';
import { HealthController } from './health.controller.js';
import { ServiceAuthGuard } from './service-auth.guard.js';

// Composition root: wires infrastructure and domain modules, holds no business logic.
@Module({})
export class AppModule {
  static forRoot(config: ApiConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        DatabaseModule.forRoot(config.database),
        RateLimitModule,
        EarlyAccessModule,
        ContactModule,
      ],
      controllers: [HealthController],
      providers: [
        { provide: API_CONFIG, useValue: config },
        { provide: APP_GUARD, useClass: ServiceAuthGuard },
        { provide: APP_FILTER, useClass: ErrorEnvelopeFilter },
      ],
    };
  }
}
