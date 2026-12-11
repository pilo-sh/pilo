import { REDACTED } from './admin-client.constants.js';

/**
 * Replaces every occurrence of a secret in a text. The last barrier before anything leaves the
 * server (a tool result, an error, a log line): the credential is never put there on purpose.
 */
export function redact(text: string, secrets: readonly string[]): string {
  return secrets
    .filter((secret) => secret.length > 0)
    .reduce((current, secret) => current.split(secret).join(REDACTED), text);
}
