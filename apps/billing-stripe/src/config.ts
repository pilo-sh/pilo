import type { AdapterConfig } from './adapter.types.js';
import { adapterEnvironmentSchema } from './config.schemas.js';

// Typed and validated at startup; the only place the adapter reads its environment.
export function loadAdapterConfig(environment: NodeJS.ProcessEnv): AdapterConfig {
  const parsed = adapterEnvironmentSchema.safeParse(environment);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Invalid environment configuration: ${fields}`);
  }
  return {
    port: parsed.data.PORT,
    secret: parsed.data.BILLING_ADAPTER_SECRET,
    logLevel: parsed.data.LOG_LEVEL,
  };
}
