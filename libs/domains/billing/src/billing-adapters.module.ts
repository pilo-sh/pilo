import {
  type DynamicModule,
  Global,
  Inject,
  Logger,
  Module,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { safeErrorMessage } from '@pilo-platform/redaction';
import { ReloadingTlsMaterial, type TlsMaterialFiles } from '@pilo-platform/workload-tls';
import { BILLING_ADAPTER_ENDPOINTS } from './application/billing.constants.js';
import { adapterEndpoints } from './infrastructure/adapter/adapter-endpoints.js';
import {
  WORKLOAD_TLS_LOG_CONTEXT,
  WORKLOAD_TLS_MATERIAL,
} from './infrastructure/billing.constants.js';
import type { AdapterSettings } from './infrastructure/billing.types.js';

// The billing provider adapters this process may call (ADR-010), as Pilo injected them; shared
// by the API and worker billing modules. When an adapter is in mtls mode, this workload's TLS
// material is read at startup (the process does not start without it) and reloaded as it
// rotates (#99).
@Global()
@Module({})
export class BillingAdaptersModule implements OnApplicationShutdown {
  constructor(
    @Inject(WORKLOAD_TLS_MATERIAL) private readonly material: ReloadingTlsMaterial | null,
  ) {}

  static forRoot(
    adapters: Record<string, AdapterSettings>,
    workloadTls: TlsMaterialFiles | undefined,
  ): DynamicModule {
    const mtls = Object.values(adapters).some(({ security }) => security.mode === 'mtls');
    return {
      module: BillingAdaptersModule,
      providers: [
        {
          provide: WORKLOAD_TLS_MATERIAL,
          useFactory: () => {
            if (!mtls || !workloadTls) {
              return null;
            }
            const logger = new Logger(WORKLOAD_TLS_LOG_CONTEXT);
            return new ReloadingTlsMaterial(workloadTls, {
              onError: (error) =>
                logger.warn(
                  `Rotated TLS material not usable, the current one stays in use: ${safeErrorMessage(error)}`,
                ),
            });
          },
        },
        {
          provide: BILLING_ADAPTER_ENDPOINTS,
          useFactory: (material: ReloadingTlsMaterial | null) =>
            adapterEndpoints(adapters, material),
          inject: [WORKLOAD_TLS_MATERIAL],
        },
      ],
      exports: [BILLING_ADAPTER_ENDPOINTS],
    };
  }

  onApplicationShutdown(): void {
    this.material?.close();
  }
}
