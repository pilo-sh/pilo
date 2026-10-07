import {
  BEARER_PATTERN,
  FAILED_QUERY_PATTERN,
  MAX_DEPTH,
  REDACTED,
  SENSITIVE_KEYS,
} from './redaction.constants.js';
import { safeError } from './safe-error.js';

function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEYS.has(key.toLowerCase().replaceAll(/[-_]/g, ''));
}

// Last defence on free text: bearer credentials and a database driver's query and parameters.
export function redactText(text: string): string {
  return text
    .replaceAll(BEARER_PATTERN, (_match, scheme: string) => `${scheme} ${REDACTED}`)
    .replaceAll(FAILED_QUERY_PATTERN, `Failed query: ${REDACTED}`);
}

function visit(value: unknown, depth: number, seen: WeakSet<object>): unknown {
  if (typeof value === 'string') {
    return redactText(value);
  }
  if (value instanceof Error) {
    return safeError(value, { withStack: true });
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (seen.has(value) || depth >= MAX_DEPTH) {
    return REDACTED;
  }
  seen.add(value);
  if (Array.isArray(value)) {
    return value.map((item) => visit(item, depth + 1, seen));
  }
  if (value instanceof Date) {
    return value;
  }
  const entries = value instanceof Map ? [...value.entries()] : Object.entries(value);
  return Object.fromEntries(
    entries.map(([key, item]) => [
      key,
      typeof key === 'string' && isSensitiveKey(key) ? REDACTED : visit(item, depth + 1, seen),
    ]),
  );
}

// Defence in depth at the last point of output (#70): masks values under sensitive keys (in any
// case, at any depth), reduces errors to safeError, and masks bearer credentials and query dumps in
// text. It never replaces not producing secrets in the first place (safeError).
export function redact(value: unknown): unknown {
  return visit(value, 0, new WeakSet());
}
