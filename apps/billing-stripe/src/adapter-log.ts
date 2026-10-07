import { redact } from '@pilo-platform/redaction';
import { ADAPTER_SERVICE_NAME } from './adapter.constants.js';

// billing-stripe's structured log lines (#70): redacted before they are written, like Platform's,
// although the adapter only logs request lines (never bodies, headers or provider answers).
export function createAdapterLog(
  verbose: boolean,
  write: (line: string) => void,
): (entry: Record<string, unknown>) => void {
  return (entry) => {
    if (verbose) {
      write(
        `${JSON.stringify(redact({ timestamp: new Date().toISOString(), service: ADAPTER_SERVICE_NAME, ...entry }))}\n`,
      );
    }
  };
}
