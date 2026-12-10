import { Logger } from '@nestjs/common';
import { safeError } from '@pilo/redaction';
import {
  BETTER_AUTH_LOG_MESSAGES,
  BETTER_AUTH_LOGGER_CONTEXT,
  SESSION_GATE,
} from './identity.constants.js';
import type { BetterAuthLogLevel } from './identity.types.js';

// Better Auth's own log lines go to the process logger instead of the console (#70). Their text comes
// from a third-party library and is never written: only a fixed Pilo message, the level, the
// errors among the arguments reduced to safe errors, and how many other arguments were left out.
// A session Pilo's own gate refused (two-factor authentication, #432) is no failure: what Better
// Auth then reports as an error is written at debug level.
export function betterAuthLogger() {
  const logger = new Logger(BETTER_AUTH_LOGGER_CONTEXT);
  return {
    level: 'warn' as const,
    log: (level: BetterAuthLogLevel, _message: string, ...args: unknown[]) => {
      const errors = args.filter((arg) => arg instanceof Error).map((arg) => safeError(arg));
      const entry = {
        message: BETTER_AUTH_LOG_MESSAGES[level] ?? BETTER_AUTH_LOG_MESSAGES.debug,
        level,
        ...(errors.length > 0 ? { errors } : {}),
        ...(args.length > errors.length ? { omittedArguments: args.length - errors.length } : {}),
      };
      const sessionRefusedByGate = SESSION_GATE.getStore()?.refusedFor !== undefined;
      if (level === 'error' && !sessionRefusedByGate) {
        logger.error(entry);
      } else if (level === 'warn' && !sessionRefusedByGate) {
        logger.warn(entry);
      } else {
        logger.debug(entry);
      }
    },
  };
}
