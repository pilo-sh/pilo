import http, { type IncomingMessage } from 'node:http';
import https from 'node:https';
import type { LookupFunction } from 'node:net';
import {
  GUARDED_FETCH_MAX_BYTES,
  GUARDED_FETCH_PROTOCOLS,
  GUARDED_FETCH_TIMEOUT_MS,
  HTTP_REDIRECT_MAX,
  HTTP_REDIRECT_MIN,
  HTTP_STATUS_MIN,
  NULL_BODY_STATUSES,
  OUTBOUND_ADDRESS_REFUSED_CODE,
  OUTBOUND_TIMEOUT_CODE,
} from './outbound.constants.js';
import { OutboundAddressRefusedError } from './outbound.errors.js';
import type { Fetch, GuardedFetchOptions } from './outbound.types.js';

function toResponse(incoming: IncomingMessage, body: Buffer): Response {
  const status = incoming.statusCode ?? 0;
  const headers = new Headers();
  for (const [name, value] of Object.entries(incoming.headers)) {
    for (const item of Array.isArray(value) ? value : [value ?? '']) {
      headers.append(name, item);
    }
  }
  // The body is given whole and as received: its length and encoding headers no longer apply.
  headers.delete('content-length');
  headers.delete('transfer-encoding');
  return new Response(NULL_BODY_STATUSES.includes(status) ? null : new Uint8Array(body), {
    status,
    statusText: incoming.statusMessage ?? '',
    headers,
  });
}

// A fetch for destinations an application set: over node:http(s) with the gate's `lookup`, so
// the socket connects to the addresses that were checked, on a connection of its own (never a
// pooled one opened under another rule). It follows no redirect: a 3xx is returned as it is, or
// refused when the caller asked for `redirect: 'error'`. The body is read whole, up to a limit.
export function createGuardedFetch(
  gate: { lookup: LookupFunction; refusesLiteral: (hostname: string) => boolean },
  options: GuardedFetchOptions = {},
): Fetch {
  const timeoutMs = options.timeoutMs ?? GUARDED_FETCH_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? GUARDED_FETCH_MAX_BYTES;
  return async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (!GUARDED_FETCH_PROTOCOLS.includes(url.protocol)) {
      throw new TypeError('Only HTTP and HTTPS are fetched');
    }
    // Credentials in the URL never get this far: the platform's Request refuses them.
    if (gate.refusesLiteral(url.hostname)) {
      throw new OutboundAddressRefusedError();
    }
    const body = request.body === null ? undefined : Buffer.from(await request.arrayBuffer());
    const headers: Record<string, string> = { 'accept-encoding': 'identity' };
    request.headers.forEach((value, name) => {
      headers[name] = value;
    });
    headers['accept-encoding'] = 'identity';
    return new Promise<Response>((resolve, reject) => {
      const client = url.protocol === 'https:' ? https : http;
      const outgoing = client.request(
        url,
        {
          method: request.method,
          headers,
          lookup: gate.lookup,
          agent: false,
          timeout: timeoutMs,
          signal: request.signal,
        },
        (incoming) => {
          const status = incoming.statusCode ?? 0;
          const redirect = status >= HTTP_REDIRECT_MIN && status <= HTTP_REDIRECT_MAX;
          if (status < HTTP_STATUS_MIN || (redirect && request.redirect === 'error')) {
            incoming.destroy();
            reject(new TypeError('The answer is a redirect, which is not followed'));
            return;
          }
          const chunks: Buffer[] = [];
          let size = 0;
          incoming.on('data', (chunk: Buffer) => {
            size += chunk.length;
            if (size > maxBytes) {
              incoming.destroy(new TypeError('The answer is too large'));
            } else {
              chunks.push(chunk);
            }
          });
          incoming.on('error', reject);
          incoming.on('end', () => resolve(toResponse(incoming, Buffer.concat(chunks))));
        },
      );
      outgoing.on('timeout', () =>
        outgoing.destroy(
          Object.assign(new Error(OUTBOUND_TIMEOUT_CODE), { code: OUTBOUND_TIMEOUT_CODE }),
        ),
      );
      outgoing.on('error', (error: NodeJS.ErrnoException) =>
        reject(
          error.code === OUTBOUND_ADDRESS_REFUSED_CODE ? new OutboundAddressRefusedError() : error,
        ),
      );
      outgoing.end(body);
    });
  };
}
