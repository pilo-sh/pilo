import { ERROR_MESSAGES } from '~/console.constants';

// The console's message for an API error code; any other answers with the generic failure.
export function errorKey(code: string | undefined): string {
  return (code && ERROR_MESSAGES[code]) || 'errors.failed';
}
