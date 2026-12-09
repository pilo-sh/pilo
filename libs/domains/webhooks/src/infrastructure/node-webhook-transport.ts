import http from 'node:http';
import https from 'node:https';
import { OUTBOUND_ADDRESS_REFUSED_CODE, type OutboundGate } from '@pilo/outbound';
import type { WebhookRequest, WebhookTransport } from '../application/webhooks.types.js';
import { WEBHOOK_ATTEMPT_TIMEOUT_MS } from '../domain/webhooks.constants.js';
import type { WebhookAttemptError, WebhookAttemptOutcome } from '../domain/webhooks.types.js';
import {
  TIMEOUT_CODE,
  TLS_CODE_PATTERN,
  UNRESOLVED_CODES,
  WEBHOOK_USER_AGENT,
} from './webhooks.constants.js';

// Sends one signed event (ADR-018 § 4). The host is resolved at each attempt, through the
// instance's outbound gate, and the connection goes to the address that was checked, so a name
// pointing (or rebinding) to the instance's own network is refused. Redirects are not followed;
// the response body is never read.
export class NodeWebhookTransport implements WebhookTransport {
  constructor(
    private readonly gate: OutboundGate,
    private readonly timeoutMs = WEBHOOK_ATTEMPT_TIMEOUT_MS,
  ) {}

  send(request: WebhookRequest): Promise<WebhookAttemptOutcome> {
    const started = performance.now();
    const elapsed = () => Math.round(performance.now() - started);
    const url = new URL(request.url);
    // Private addresses: never on an operated instance, the instance's setting otherwise.
    const allowed = this.gate.allowsPrivate(request.allowPrivateAddresses);
    const refused =
      (!allowed && url.protocol !== 'https:') ||
      this.gate.refusesLiteral(url.hostname, request.allowPrivateAddresses);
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
          lookup: this.gate.lookup(request.allowPrivateAddresses),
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

function codedError(code: string): NodeJS.ErrnoException {
  return Object.assign(new Error(code), { code });
}

function classify(error: NodeJS.ErrnoException): WebhookAttemptError {
  const code = error.code ?? '';
  if (code === OUTBOUND_ADDRESS_REFUSED_CODE) {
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
