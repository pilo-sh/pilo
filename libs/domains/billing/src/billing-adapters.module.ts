import { type DynamicModule, Global, Module } from '@nestjs/common';
import { BILLING_ADAPTER_ENDPOINTS } from './application/billing.constants.js';
import type { AdapterEndpoint } from './infrastructure/billing.types.js';

// The billing provider adapters this process may call (ADR-010), as Pilo injected them; shared
// by the API and worker billing modules.
@Global()
@Module({})
export class BillingAdaptersModule {
  static forRoot(endpoints: Record<string, AdapterEndpoint>): DynamicModule {
    return {
      module: BillingAdaptersModule,
      providers: [{ provide: BILLING_ADAPTER_ENDPOINTS, useValue: endpoints }],
      exports: [BILLING_ADAPTER_ENDPOINTS],
    };
  }
}
