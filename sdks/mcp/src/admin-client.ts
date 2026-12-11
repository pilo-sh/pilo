import {
  ALLOWED_OPERATIONS,
  CONNECTION_ERROR_CODE,
  DEFAULT_TIMEOUT_MS,
  JSON_TYPE,
  MAX_ERROR_MESSAGE_LENGTH,
  REQUEST_ID_HEADER,
  UNKNOWN_ERROR_CODE,
} from './admin-client.constants.js';
import type {
  AdminAnswer,
  AdminClient,
  AdminClientOptions,
  AdminPath,
  AdminRequest,
  HttpMethod,
  PiloErrorEnvelope,
  QueryValue,
} from './admin-client.types.js';
import { OperationNotAllowedError, PiloAdminError } from './errors.js';
import { ADMIN_OPERATIONS } from './generated/admin-operations.constants.js';
import { redact } from './redaction.js';

/** Whether a tool may call this operation (`METHOD /path` of the contract). */
export function isAllowedOperation(route: string): boolean {
  return (
    (ALLOWED_OPERATIONS as readonly string[]).includes(route) &&
    ADMIN_OPERATIONS.some((operation) => `${operation.method} ${operation.path}` === route)
  );
}

/** The admin scopes an allowed operation requires, all of them; empty for an unknown route. */
export function scopesOfRoute(route: string): readonly string[] {
  return (
    ADMIN_OPERATIONS.find((operation) => `${operation.method} ${operation.path}` === route)
      ?.scopes ?? []
  );
}

function fill(path: string, params: Record<string, string> = {}): string {
  return path.replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = params[name];
    if (value === undefined || value === '') {
      throw new Error(`Missing path parameter ${name}`);
    }
    return encodeURIComponent(value);
  });
}

function queryString(query: Record<string, QueryValue> = {}): string {
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value !== undefined) search.set(name, String(value));
  }
  const encoded = search.toString();
  return encoded === '' ? '' : `?${encoded}`;
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

async function refusal(
  route: string,
  response: Response,
  credential: string,
): Promise<PiloAdminError> {
  let envelope: PiloErrorEnvelope = {};
  try {
    const parsed: unknown = await response.json();
    if (typeof parsed === 'object' && parsed !== null) envelope = parsed as PiloErrorEnvelope;
  } catch {
    // Not Pilo's envelope: a proxy's page. Its content is never passed on.
  }
  const code = text(envelope.code) ?? UNKNOWN_ERROR_CODE;
  const message = redact(text(envelope.message) ?? `HTTP ${response.status}`, [credential]).slice(
    0,
    MAX_ERROR_MESSAGE_LENGTH,
  );
  const requestId = text(envelope.requestId) ?? text(response.headers.get(REQUEST_ID_HEADER));
  return new PiloAdminError(route, response.status, code, message, requestId);
}

/**
 * The admin API client of the MCP server, typed from the generated contract. It only sends the
 * operations the tools are allowed (`ALLOWED_OPERATIONS`), only to the configured origin, never
 * follows a redirect (the credential would go with it), and never puts the credential anywhere
 * but the `Authorization` header.
 */
export function createAdminClient(options: AdminClientOptions): AdminClient {
  const doFetch = options.fetch ?? globalThis.fetch;
  const base = options.apiUrl;
  const prefix = base.pathname.replace(/\/+$/, '');
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  return {
    async request<P extends AdminPath, M extends HttpMethod>(
      method: M,
      path: P,
      request: AdminRequest = {},
    ): Promise<AdminAnswer<P, M>> {
      const route = `${method} ${path}`;
      if (!isAllowedOperation(route)) throw new OperationNotAllowedError(route);
      const url = new URL(
        `${prefix}${fill(path, request.params)}${queryString(request.query)}`,
        base,
      );
      // Defence in depth: a path parameter can never move the request to another host.
      if (url.origin !== base.origin) throw new OperationNotAllowedError(route);

      const headers: Record<string, string> = {
        accept: JSON_TYPE,
        authorization: `Bearer ${options.credential}`,
      };
      if (request.body !== undefined) headers['content-type'] = JSON_TYPE;
      let response: Response;
      try {
        response = await doFetch(url, {
          method,
          headers,
          body: request.body === undefined ? undefined : JSON.stringify(request.body),
          redirect: 'error',
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch {
        // The cause (DNS, TLS, timeout) may quote the request: it is not passed on.
        throw new PiloAdminError(
          route,
          0,
          CONNECTION_ERROR_CODE,
          'Pilo did not answer: check PILO_API_URL and that the instance is reachable',
          undefined,
        );
      }
      if (!response.ok) throw await refusal(route, response, options.credential);
      if (response.status === 204) return undefined as AdminAnswer<P, M>;
      try {
        return (await response.json()) as AdminAnswer<P, M>;
      } catch {
        throw new PiloAdminError(
          route,
          response.status,
          UNKNOWN_ERROR_CODE,
          'The answer is not JSON: is PILO_API_URL the API of a Pilo instance?',
          text(response.headers.get(REQUEST_ID_HEADER)),
        );
      }
    },
  };
}
