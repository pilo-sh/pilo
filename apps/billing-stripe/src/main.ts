import { SHUTDOWN_TIMEOUT_MS } from './adapter.constants.js';
import { loadAdapterConfig } from './config.js';
import { createAdapterServer } from './server.js';
import { stripeHandlers } from './stripe/stripe-handlers.js';

// billing-stripe: the Stripe adapter component of a Platform instance (ADR-010), deployed by
// Pilo Control next to Platform.
function bootstrap(): void {
  const config = loadAdapterConfig(process.env);
  const verbose = config.logLevel === 'debug' || config.logLevel === 'info';
  const log = (entry: Record<string, unknown>) => {
    if (verbose) {
      process.stdout.write(
        `${JSON.stringify({ timestamp: new Date().toISOString(), service: 'billing-stripe', ...entry })}\n`,
      );
    }
  };
  const server = createAdapterServer({ secret: config.secret, handlers: stripeHandlers(), log });
  server.listen(config.port, () => log({ message: 'billing-stripe listening', port: config.port }));
  // Graceful shutdown: stop accepting, let in-flight calls finish, exit.
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, () => {
      server.close(() => process.exit(0));
      setTimeout(() => process.exit(0), SHUTDOWN_TIMEOUT_MS).unref();
    });
  }
}

bootstrap();
