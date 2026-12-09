import { Logger } from '@nestjs/common';
import { safeError, type TrustedErrorClass } from '@pilo/redaction';
import { RedactingLogger } from './redacting-logger.js';

// Runs a process's bootstrap so that nothing raw ever reaches the output (#70): the process logger
// is redacting from the first line, a failed start is logged as a safe error and still fails the
// process, and an unhandled rejection or exception is logged the same way before exiting, as Node
// would have (without printing the error object, its causes and properties).
// `explained` names the error classes whose message the code fixes and that tell the operator
// what to set: a start refused by one of them says why (#401).
export async function runProcess(
  name: string,
  bootstrap: () => Promise<void>,
  explained: readonly TrustedErrorClass[] = [],
): Promise<void> {
  Logger.overrideLogger(new RedactingLogger());
  const logger = new Logger(name);
  const fatal = (message: string) => (error: unknown) => {
    logger.fatal({ message, error: safeError(error, { withStack: true }) });
    process.exit(1);
  };
  process.on('unhandledRejection', fatal('Unhandled rejection'));
  process.on('uncaughtException', fatal('Uncaught exception'));
  try {
    await bootstrap();
  } catch (error) {
    logger.fatal({
      message: 'Startup failed',
      error: safeError(error, { withStack: true, trusted: explained }),
    });
    process.exitCode = 1;
  }
}
