import {
  ENV_ADMIN_TOKEN,
  ENV_ALLOW_WRITES,
  ENV_API_URL,
  LOCAL_HOSTNAMES,
  TRUE_VALUES,
} from './config.constants.js';
import type { Environment, McpConfig } from './config.types.js';

/** A configuration the server refuses to start with. Its message never quotes a value. */
export class ConfigError extends Error {
  override readonly name = 'ConfigError';
}

/**
 * The instance's API origin. HTTPS, or plain HTTP to the local machine only: the credential
 * never travels in clear over a network. No user information, query or fragment.
 */
export function parseApiUrl(value: string | undefined): URL {
  if (value === undefined || value.trim() === '') {
    throw new ConfigError(`${ENV_API_URL} is not set: the API origin of the Pilo instance`);
  }
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new ConfigError(`${ENV_API_URL} is not a URL`);
  }
  if (url.username !== '' || url.password !== '' || url.search !== '' || url.hash !== '') {
    throw new ConfigError(`${ENV_API_URL} must not carry credentials, a query or a fragment`);
  }
  const local = LOCAL_HOSTNAMES.includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    throw new ConfigError(
      `${ENV_API_URL} must use HTTPS (plain HTTP is accepted for localhost only)`,
    );
  }
  return url;
}

/** Reads the configuration from the environment, or explains what is missing. */
export function loadConfig(environment: Environment): McpConfig {
  const apiUrl = parseApiUrl(environment[ENV_API_URL]);
  const credential = environment[ENV_ADMIN_TOKEN]?.trim() ?? '';
  if (credential === '') {
    throw new ConfigError(`${ENV_ADMIN_TOKEN} is not set: the admin credential (README.md)`);
  }
  const writes = environment[ENV_ALLOW_WRITES]?.trim().toLowerCase() ?? '';
  return { apiUrl, credential, allowWrites: TRUE_VALUES.includes(writes) };
}
