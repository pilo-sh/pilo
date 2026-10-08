import { X509Certificate } from 'node:crypto';
import { request as httpsRequest } from 'node:https';
import { PROTOCOL_HEADER, PROTOCOL_VERSION } from '@pilo-platform/billing-provider-protocol';
import { TLS_MIN_VERSION, hasPeerIdentity } from '@pilo-platform/workload-tls';
import type { AdapterEndpoint, AdapterRequest, AdapterResponse } from '../billing.types.js';

// One call to an adapter, authenticated in the endpoint's explicit security mode (#99). Throws
// when the adapter cannot be reached or authenticated; in mtls mode a refused handshake or an
// unexpected identity is such a failure, never a reason to try the shared secret.
export function callAdapter(
  endpoint: AdapterEndpoint,
  path: string,
  request: AdapterRequest,
): Promise<AdapterResponse> {
  const url = new URL(path, endpoint.url);
  const headers: Record<string, string> = { [PROTOCOL_HEADER]: PROTOCOL_VERSION };
  const body = request.body === undefined ? undefined : JSON.stringify(request.body);
  if (body !== undefined) {
    headers['content-type'] = 'application/json';
  }
  const { security } = endpoint;
  if (security.mode === 'shared-secret') {
    return sharedSecretCall(url, request, body, {
      ...headers,
      authorization: `Bearer ${security.secret}`,
    });
  }
  return mtlsCall(url, request, body, headers, security);
}

async function sharedSecretCall(
  url: URL,
  request: AdapterRequest,
  body: string | undefined,
  headers: Record<string, string>,
): Promise<AdapterResponse> {
  const response = await fetch(url, {
    method: request.method,
    headers,
    body,
    signal: AbortSignal.timeout(request.timeoutMs),
  });
  return {
    ok: response.ok,
    protocolVersion: response.headers.get(PROTOCOL_HEADER),
    body: await response.json().catch(() => null),
  };
}

// A fresh connection per call: every call verifies the adapter's current certificate and
// identity, and presents this workload's current (rotated) certificate.
function mtlsCall(
  url: URL,
  request: AdapterRequest,
  body: string | undefined,
  headers: Record<string, string>,
  security: Extract<AdapterEndpoint['security'], { mode: 'mtls' }>,
): Promise<AdapterResponse> {
  const { cert, key, ca } = security.tls.current;
  return new Promise((resolve, reject) => {
    const outgoing = httpsRequest(
      url,
      {
        method: request.method,
        headers,
        cert,
        key,
        ca,
        minVersion: TLS_MIN_VERSION,
        rejectUnauthorized: true,
        agent: false,
        signal: AbortSignal.timeout(request.timeoutMs),
        // The adapter is recognized by its exact workload identity, never by a DNS name.
        checkServerIdentity: (_host, certificate) =>
          hasPeerIdentity(new X509Certificate(certificate.raw), security.peerIdentity)
            ? undefined
            : new Error('The adapter does not present the expected workload identity'),
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('error', reject);
        response.on('end', () => {
          const status = response.statusCode ?? 0;
          const protocolVersion = response.headers[PROTOCOL_HEADER];
          resolve({
            ok: status >= 200 && status < 300,
            protocolVersion: typeof protocolVersion === 'string' ? protocolVersion : null,
            body: parseJson(Buffer.concat(chunks).toString('utf8')),
          });
        });
      },
    );
    outgoing.on('error', reject);
    outgoing.end(body);
  });
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}
