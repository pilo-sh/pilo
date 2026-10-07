import { ConsoleLogger, type LogLevel } from '@nestjs/common';
import { redact } from '@pilo-platform/redaction';

function framesOnly(stack: unknown): string | undefined {
  if (typeof stack !== 'string') {
    return undefined;
  }
  const frames = stack.split('\n').filter((line) => /^\s+at\s/.test(line));
  return frames.length > 0 ? frames.join('\n') : undefined;
}

// The process logger of the API and the worker (#70): every message, wherever it comes from (our
// code, Nest's own exception handling, libraries routed here), is redacted before it is written,
// and a stack keeps its frames only (its first line repeats the error's message).
export class RedactingLogger extends ConsoleLogger {
  protected override printMessages(
    messages: unknown[],
    context?: string,
    logLevel?: LogLevel,
    writeStreamType?: 'stdout' | 'stderr',
    errorStack?: unknown,
    params?: Record<string, unknown>,
  ): void {
    super.printMessages(
      messages.map((message) => redact(message)),
      context,
      logLevel,
      writeStreamType,
      framesOnly(errorStack),
      params ? (redact(params) as Record<string, unknown>) : params,
    );
  }

  protected override printStackTrace(stack: string): void {
    const frames = framesOnly(stack);
    if (frames) {
      super.printStackTrace(frames);
    }
  }
}
