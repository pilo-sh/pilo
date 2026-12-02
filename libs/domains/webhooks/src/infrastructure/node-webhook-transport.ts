import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { isIP, type LookupFunction } from 'node:net';
import type { WebhookRequest, WebhookTransport } from '../application/webhooks.types.js';
import { isPrivateAddress } from '../domain/endpoint-url.js';
import { WEBHOOK_ATTEMPT_TIMEOUT_MS } from '../domain/webhooks.constants.js';
import type { WebhookAttemptError, WebhookAttemptOutcome } from '../domain/webhooks.types.js';
import {
  ADDRESS_REFUSED_CODE,
  TIMEOUT_CODE,
  TLS_CODE_PATTERN,
  UNRESOLVED_CODES,
  WEBHOOK_USER_AGENT,
} from './webhooks.constants.js';
import type { Resolver } from './webhooks.types.js';

// Sends one signed event (ADR-018 § 4). The host is resolved at each attempt and the connection
// goes to the address that was checked, so a name pointing (or rebinding) to the instance's own
// network is refused. Redirects are not followed; the response body is never read.
export class NodeWebhookTransport implements WebhookTransport {
  constructor(
    private readonly resolve: Resolver = defaultResolver,
    private readonly timeoutMs = WEBHOOK_ATTEMPT_TIMEOUT_MS,
  ) {}

  send(request: WebhookRequest): Promise<WebhookAttemptOutcome> {
    const started = performance.now();
    const elapsed = () => Math.round(performance.now() - started);
    const url = new URL(request.url);
    const literal = url.hostname.replace(/^\[(.*)\]$/, '$1');
    const refused =
      !request.allowPrivateAddresses &&
      (url.protocol !== 'https:' || (isIP(literal) !== 0 && isPrivateAddress(literal)));
    if (refused) {
      return Promise.resolve({ httpStatus: null, error: 'ADDRESS_REFUSED', durationMs: elapsed() });
    }
    return new Promise((resolve) => {
      let settled = false;
      const finish = (httpStatus: number | null, error: WebhookAttemptError | null) => {
        if (!settled) {
          settled = true;
          resolve({ httpStatus, error, durationMs: elapsed() });
        }
      };
      const client = url.protocol === 'https:' ? https : http;
      const outgoing = client.request(
        url,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'user-agent': WEBHOOK_USER_AGENT,
            ...request.headers,
          },
          lookup: checkedLookup(this.resolve, request.allowPrivateAddresses),
          timeout: this.timeoutMs,
        },
        (response) => {
          finish(response.statusCode ?? null, null);
          response.destroy();
        },
      );
      outgoing.on('timeout', () => outgoing.destroy(codedError(TIMEOUT_CODE)));
      outgoing.on('error', (error) => finish(null, classify(error)));
      outgoing.end(request.body);
    });
  }
}

function defaultResolver(hostname: string): Promise<LookupAddress[]> {
  return new Promise((resolve, reject) => {
    dnsLookup(hostname, { all: true }, (error, addresses) =>
      error ? reject(error) : resolve(addresses),
    );
  });
}

// Every address the name resolves to must be public, unless private addresses are allowed.
function checkedLookup(resolve: Resolver, allowPrivateAddresses: boolean): LookupFunction {
  return (hostname, options, callback) => {
    resolve(hostname).then(
      (addresses) => {
        const [first] = addresses;
        if (
          !first ||
          (!allowPrivateAddresses && addresses.some((entry) => isPrivateAddress(entry.address)))
        ) {
          callback(codedError(first ? ADDRESS_REFUSED_CODE : 'ENOTFOUND'), '', 0);
        } else if (options.all) {
          callback(null, addresses);
        } else {
          callback(null, first.address, first.family);
        }
      },
      (error: NodeJS.ErrnoException) => callback(error, '', 0),
    );
  };
}

function codedError(code: string): NodeJS.ErrnoException {
  return Object.assign(new Error(code), { code });
}

function classify(error: NodeJS.ErrnoException): WebhookAttemptError {
  const code = error.code ?? '';
  if (code === ADDRESS_REFUSED_CODE) {
    return 'ADDRESS_REFUSED';
  }
  if (UNRESOLVED_CODES.includes(code)) {
    return 'UNRESOLVED';
  }
  if (code === TIMEOUT_CODE || code === 'ETIMEDOUT') {
    return 'TIMEOUT';
  }
  return TLS_CODE_PATTERN.test(code) ? 'TLS_FAILED' : 'CONNECTION_FAILED';
}
