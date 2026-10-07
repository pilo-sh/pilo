import { Logger } from '@nestjs/common';
import { redactText, safeError } from '@pilo-platform/redaction';
import { BETTER_AUTH_LOGGER_CONTEXT } from './identity.constants.js';
import type { BetterAuthLogLevel } from './identity.types.js';

// Better Auth's own log lines go to the process logger instead of the console (#70): its message
// text is masked as free text, errors are reduced to safe errors, and any other argument (a raw
// provider answer, a request, an object holding tokens) is left out.
export function betterAuthLogger() {
  const logger = new Logger(BETTER_AUTH_LOGGER_CONTEXT);
  return {
    level: 'warn' as const,
    log: (level: BetterAuthLogLevel, message: string, ...args: unknown[]) => {
      const errors = args.filter((arg) => arg instanceof Error).map((arg) => safeError(arg));
      const entry = {
        message: redactText(message),
        ...(errors.length > 0 ? { errors } : {}),
        ...(args.length > errors.length ? { omittedArguments: args.length - errors.length } : {}),
      };
      if (level === 'error') {
        logger.error(entry);
      } else if (level === 'warn') {
        logger.warn(entry);
      } else {
        logger.debug(entry);
      }
    },
  };
}
