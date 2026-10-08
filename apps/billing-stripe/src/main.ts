import { safeErrorMessage } from '@pilo-platform/redaction';
import { ReloadingTlsMaterial } from '@pilo-platform/workload-tls';
import { SHUTDOWN_TIMEOUT_MS } from './adapter.constants.js';
import type { AdapterConfig, ServerSecurity } from './adapter.types.js';
import { loadAdapterConfig } from './config.js';
import { createAdapterLog } from './adapter-log.js';
import { createAdapterServer } from './server.js';
import { stripeHandlers } from './stripe/stripe-handlers.js';

// billing-stripe: the Stripe adapter component of a Platform instance (ADR-010), deployed by
// Pilo Control next to Platform.
function bootstrap(): void {
  const config = loadAdapterConfig(process.env);
  const verbose = config.logLevel === 'debug' || config.logLevel === 'info';
  const log = createAdapterLog(verbose, (line) => process.stdout.write(line));
  const server = createAdapterServer({
    security: serverSecurity(config.security, log),
    handlers: stripeHandlers(),
    log,
  });
  server.listen(config.port, () => log({ message: 'billing-stripe listening', port: config.port }));
  // Graceful shutdown: stop accepting, let in-flight calls finish, exit.
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, () => {
      server.close(() => process.exit(0));
      setTimeout(() => process.exit(0), SHUTDOWN_TIMEOUT_MS).unref();
    });
  }
}

// In mtls mode the workload's material is read now (the adapter does not start without it), then
// reloaded as Control rotates it.
function serverSecurity(
  security: AdapterConfig['security'],
  log: (entry: Record<string, unknown>) => void,
): ServerSecurity {
  if (security.mode === 'shared-secret') {
    return security;
  }
  const tls = new ReloadingTlsMaterial(security.files, {
    onError: (error) =>
      log({
        message: 'Rotated TLS material not usable, the current one stays in use',
        error: safeErrorMessage(error),
      }),
  });
  return { mode: 'mtls', tls, peerIdentity: security.peerIdentity };
}

bootstrap();
