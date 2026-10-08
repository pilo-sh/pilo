import type { ReloadingTlsMaterial } from '@pilo-platform/workload-tls';
import type { AdapterEndpoint, AdapterSettings } from '../billing.types.js';

// The configured adapters, bound to this workload's TLS material for those in mtls mode.
export function adapterEndpoints(
  adapters: Record<string, AdapterSettings>,
  material: ReloadingTlsMaterial | null,
): Record<string, AdapterEndpoint> {
  return Object.fromEntries(
    Object.entries(adapters).map(([provider, { url, security }]): [string, AdapterEndpoint] => {
      if (security.mode === 'shared-secret') {
        return [provider, { url, security }];
      }
      if (!material) {
        throw new Error(`The ${provider} adapter is in mtls mode without workload TLS material`);
      }
      return [provider, { url, security: { ...security, tls: material } }];
    }),
  );
}
