import {
  MAX_CAUSES,
  SAFE_CODE_PATTERN,
  SAFE_ERROR_FIELDS,
  SAFE_IDENTIFIER_PATTERN,
  WITHHELD_MESSAGE,
} from './redaction.constants.js';
import type { SafeError, SafeErrorOptions } from './redaction.types.js';

function stackFrames(stack: unknown): string | undefined {
  if (typeof stack !== 'string') {
    return undefined;
  }
  const frames = stack.split('\n').filter((line) => /^\s+at\s/.test(line));
  return frames.length > 0 ? frames.join('\n') : undefined;
}

// A message is shown only when the code fixed it: HTTP errors (already answered to the caller) and
// classes the caller trusts. Any other message may carry a value: SQL and its parameters, a
// provider's answer, a URL, an address.
// HTTP errors are recognized by their shape, so that this module runs without Nest (billing-stripe).
function isHttpException(error: Error): boolean {
  const candidate = error as Error & { getStatus?: unknown; getResponse?: unknown };
  return typeof candidate.getStatus === 'function' && typeof candidate.getResponse === 'function';
}

function trustsMessage(error: Error, options: SafeErrorOptions): boolean {
  return (
    isHttpException(error) || (options.trusted ?? []).some((trusted) => error instanceof trusted)
  );
}

function describe(error: unknown, options: SafeErrorOptions, depth: number): SafeError {
  if (!(error instanceof Error)) {
    return { name: typeof error, message: WITHHELD_MESSAGE };
  }
  const fields = error as Error & Record<string, unknown>;
  const safe: SafeError = {
    name: SAFE_IDENTIFIER_PATTERN.test(error.name) ? error.name : 'Error',
    message: trustsMessage(error, options) ? error.message : WITHHELD_MESSAGE,
  };
  if (typeof fields['code'] === 'string' && SAFE_CODE_PATTERN.test(fields['code'])) {
    safe.code = fields['code'];
  }
  for (const field of SAFE_ERROR_FIELDS) {
    const value = fields[field];
    if (typeof value === 'string' && SAFE_IDENTIFIER_PATTERN.test(value)) {
      safe[field] = value;
    }
  }
  const stack = options.withStack ? stackFrames(error.stack) : undefined;
  if (stack) {
    safe.stack = stack;
  }
  if (error.cause !== undefined && depth < MAX_CAUSES) {
    safe.cause = describe(error.cause, { ...options, withStack: false }, depth + 1);
  }
  return safe;
}

// Reduces any error to what may leave the process (#70): its name, a message only when the code
// fixed it, safe codes (SQLSTATE, Node error codes) and PostgreSQL object names, stack frames on
// request, and the same for its causes. Never SQL, parameters, `detail`, requests or credentials.
// The result holds no reference to the original error.
export function safeError(error: unknown, options: SafeErrorOptions = {}): SafeError {
  return describe(error, options, 0);
}

// One line for a stored diagnostic (e.g. a webhook's lastError, a failed job).
export function safeErrorMessage(error: unknown, options: SafeErrorOptions = {}): string {
  const parts: string[] = [];
  for (
    let current: SafeError | undefined = safeError(error, options);
    current;
    current = current.cause
  ) {
    const details = [current.code, current.constraint].filter(Boolean).join(', ');
    parts.push(`${current.name}: ${current.message}${details ? ` (${details})` : ''}`);
  }
  return parts.join(' ← ');
}
