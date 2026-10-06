import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import {
  ADAPTER_PATHS,
  OPERATIONS,
  PROTOCOL_HEADER,
  PROTOCOL_NAME,
  PROTOCOL_VERSION,
  operationSchemas,
  type DescribeResponse,
  type Operation,
  type ProtocolErrorCode,
} from '@pilo-platform/billing-provider-protocol';
import { AdapterError } from './adapter-error.js';
import { ERROR_STATUSES, MAX_REQUEST_BYTES } from './adapter.constants.js';
import type { ProviderHandlers } from './adapter.types.js';

// The protocol server of a billing provider adapter (ADR-010): no database, no public route,
// stateless. Only Platform, holding this adapter's own secret, may call it. Bodies (they carry
// provider credentials) are never logged.
export function createAdapterServer(options: {
  secret: string;
  handlers: ProviderHandlers;
  log?: (entry: Record<string, unknown>) => void;
}): Server {
  const expected = digest(`Bearer ${options.secret}`);
  return createServer((request, response) => {
    const startedAt = Date.now();
    response.on('finish', () =>
      options.log?.({
        method: request.method,
        path: request.url?.split('?')[0],
        status: response.statusCode,
        durationMs: Date.now() - startedAt,
      }),
    );
    void route(request, response).catch(() => {
      if (!response.headersSent) {
        reply(response, 500, {
          error: { code: 'PROVIDER_UNAVAILABLE', providerErrorType: 'adapter_error' },
        });
      }
    });
  });

  async function route(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const path = request.url?.split('?')[0] ?? '';
    if (request.method === 'GET' && path === ADAPTER_PATHS.live) {
      reply(response, 200, { status: 'ok' });
      return;
    }
    const authorization = request.headers.authorization ?? '';
    if (!timingSafeEqual(digest(authorization), expected)) {
      fail(response, 'UNAUTHORIZED');
      return;
    }
    if (request.headers[PROTOCOL_HEADER] !== PROTOCOL_VERSION) {
      fail(response, 'UNSUPPORTED_PROTOCOL');
      return;
    }
    if (request.method === 'GET' && path === ADAPTER_PATHS.describe) {
      const describe: DescribeResponse = {
        protocol: PROTOCOL_NAME,
        protocolVersion: PROTOCOL_VERSION,
        provider: options.handlers.provider,
        capabilities: [...options.handlers.capabilities],
      };
      reply(response, 200, describe);
      return;
    }
    const operation = path.startsWith(ADAPTER_PATHS.operationPrefix)
      ? path.slice(ADAPTER_PATHS.operationPrefix.length)
      : '';
    if (request.method !== 'POST' || !(OPERATIONS as readonly string[]).includes(operation)) {
      fail(response, 'UNKNOWN_OPERATION');
      return;
    }
    const body = await readJson(request);
    const parsed = operationSchemas[operation as Operation].request.safeParse(body);
    if (!parsed.success) {
      fail(response, 'INVALID_REQUEST');
      return;
    }
    try {
      const result = await options.handlers.handle(operation as Operation, parsed.data as never);
      reply(response, 200, { result });
    } catch (error) {
      if (error instanceof AdapterError) {
        fail(response, error.code, error.providerErrorType);
        return;
      }
      fail(response, 'PROVIDER_UNAVAILABLE', 'adapter_error');
    }
  }
}

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += (chunk as Buffer).length;
    if (size > MAX_REQUEST_BYTES) {
      return undefined;
    }
    chunks.push(chunk as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return undefined;
  }
}

function fail(response: ServerResponse, code: ProtocolErrorCode, providerErrorType?: string): void {
  reply(response, ERROR_STATUSES[code], {
    error: { code, ...(providerErrorType ? { providerErrorType } : {}) },
  });
}

function reply(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, {
    'content-type': 'application/json',
    [PROTOCOL_HEADER]: PROTOCOL_VERSION,
  });
  response.end(JSON.stringify(body));
}
