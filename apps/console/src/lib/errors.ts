import { ApiError } from './api';
import { DESTINATION_REFUSED_CODES, ERROR_MESSAGES, GENERIC_ERROR_KEY } from './errors.constants';

// The console's message key for a failed call: the API's error code when the console words it,
// the generic failure otherwise. API messages are never shown as they are.
export function errorKey(error: unknown): string {
  const code = error instanceof ApiError ? error.code : undefined;
  return (code && ERROR_MESSAGES[code]) || GENERIC_ERROR_KEY;
}

// The fields a failed call refused, to mark them invalid in a form.
export function invalidFields(error: unknown): readonly string[] {
  return error instanceof ApiError ? error.fields : [];
}

// The fields whose host, port or address the server may not connect to: worded under each field,
// from the code alone. The API's own message is never shown, and neither is an address.
export function refusedDestinations(error: unknown): readonly string[] {
  return error instanceof ApiError && error.code && DESTINATION_REFUSED_CODES.includes(error.code)
    ? error.fields
    : [];
}
