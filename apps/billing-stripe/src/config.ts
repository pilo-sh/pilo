import type { AdapterConfig } from './adapter.types.js';
import { adapterEnvironmentSchema } from './config.schemas.js';

// Typed and validated at startup; the only place the adapter reads its environment. Errors name
// variables only, never values.
export function loadAdapterConfig(environment: NodeJS.ProcessEnv): AdapterConfig {
  const parsed = adapterEnvironmentSchema.safeParse(environment);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Invalid environment configuration: ${fields}`);
  }
  const { data } = parsed;
  return {
    port: data.PORT,
    logLevel: data.LOG_LEVEL,
    security:
      data.SECURITY_MODE === 'shared-secret'
        ? { mode: 'shared-secret', secret: data.BILLING_ADAPTER_SECRET }
        : {
            mode: 'mtls',
            files: {
              certFile: data.WORKLOAD_TLS_CERT_FILE,
              keyFile: data.WORKLOAD_TLS_KEY_FILE,
              trustFile: data.WORKLOAD_TLS_TRUST_FILE,
            },
            peerIdentity: data.PEER_IDENTITY,
          },
  };
}
