// What may leave the process (#70), without any framework (also used by billing-stripe): errors
// reduced to safe fields, and the redaction of values at the last point of output.
export { REDACTED, WITHHELD_MESSAGE } from './redaction.constants.js';
export type { SafeError, SafeErrorOptions, TrustedErrorClass } from './redaction.types.js';
export { redact, redactText } from './redaction.js';
export { safeError, safeErrorMessage } from './safe-error.js';
