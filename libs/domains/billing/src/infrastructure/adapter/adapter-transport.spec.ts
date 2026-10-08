import { X509Certificate } from 'node:crypto';
import { createServer as createHttpServer, type IncomingMessage, type Server } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import type { TLSSocket } from 'node:tls';
import { createTestPki, type TestWorkloadFiles } from '@pilo-platform/testing';
import { ReloadingTlsMaterial, readTlsMaterial } from '@pilo-platform/workload-tls';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AdapterEndpoint } from '../billing.types.js';
import { callAdapter } from './adapter-transport.js';

const PLATFORM = 'urn:test:ins_1:platform';
const ADAPTER = 'urn:test:ins_1:billing-stripe';

const pki = createTestPki();
pki.ca('instance');
pki.ca('elsewhere');
const platformFiles = pki.leaf('instance', 'platform', PLATFORM);
const platformTls = new ReloadingTlsMaterial(platformFiles);
afterAll(() => {
  platformTls.close();
  pki.remove();
});

// What the fake adapter saw of each request.
interface Seen {
  authorization: string | undefined;
  clientIdentity: string | undefined;
  clientSerial: string | undefined;
  body: string;
}
const seen: Seen[] = [];
const record = (request: IncomingMessage, body: string) => {
  const peer = (request.socket as Partial<TLSSocket>).getPeerX509Certificate?.();
  seen.push({
    authorization: request.headers.authorization,
    clientIdentity: peer?.subjectAltName,
    clientSerial: peer?.serialNumber,
    body,
  });
};

function fakeAdapter(server: Server): Server {
  server.on('request', (request: IncomingMessage, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      record(request, Buffer.concat(chunks).toString('utf8'));
      response.writeHead(200, {
        'content-type': 'application/json',
        'x-billing-provider-protocol': 'v1',
      });
      response.end(JSON.stringify({ result: { ok: true } }));
    });
  });
  return server;
}

// A TLS adapter presenting `files` and requiring a client certificate from the instance CA.
const tlsAdapter = (files: TestWorkloadFiles) =>
  fakeAdapter(
    createHttpsServer({ ...readTlsMaterial(files), requestCert: true, rejectUnauthorized: true }),
  );

const servers: Server[] = [];
async function listen(server: Server, scheme: 'http' | 'https'): Promise<string> {
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `${scheme}://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
afterAll(() =>
  Promise.all(servers.map((server) => new Promise((resolve) => server.close(resolve)))),
);

const mtls = (url: string, peerIdentity = ADAPTER): AdapterEndpoint => ({
  url,
  security: { mode: 'mtls', tls: platformTls, peerIdentity },
});
const post = (endpoint: AdapterEndpoint) =>
  callAdapter(endpoint, '/v1/operations/verifyCredentials', {
    method: 'POST',
    body: { credentials: { apiSecret: 'sk', webhookSecret: 'wh' } },
    timeoutMs: 2_000,
  });

describe('adapter transport', () => {
  let adapterUrl = '';
  beforeAll(async () => {
    adapterUrl = await listen(tlsAdapter(pki.leaf('instance', 'adapter', ADAPTER)), 'https');
  });

  it('calls an adapter over mTLS, presenting the workload certificate and no secret', async () => {
    seen.length = 0;
    expect(await post(mtls(adapterUrl))).toEqual({
      ok: true,
      protocolVersion: 'v1',
      body: { result: { ok: true } },
    });
    expect(seen).toEqual([
      {
        authorization: undefined,
        clientIdentity: expect.stringContaining(`URI:${PLATFORM}`),
        clientSerial: new X509Certificate(platformTls.current.cert).serialNumber,
        body: JSON.stringify({ credentials: { apiSecret: 'sk', webhookSecret: 'wh' } }),
      },
    ]);
  });

  it('refuses an adapter that does not present the exact expected identity', async () => {
    seen.length = 0;
    // The adapter's certificate is valid for 127.0.0.1 and localhost: DNS names prove nothing.
    for (const expected of ['urn:test:ins_2:billing-stripe', `${ADAPTER}/`, '127.0.0.1']) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(post(mtls(adapterUrl, expected))).rejects.toThrow(/expected workload identity/);
    }
    const anonymous = await listen(tlsAdapter(pki.leaf('instance', 'anonymous', null)), 'https');
    await expect(post(mtls(anonymous))).rejects.toThrow(/expected workload identity/);
    expect(seen).toEqual([]);
  });

  it('refuses an adapter whose certificate is not from the trust bundle', async () => {
    seen.length = 0;
    const impostor = await listen(tlsAdapter(pki.leaf('elsewhere', 'impostor', ADAPTER)), 'https');
    await expect(post(mtls(impostor))).rejects.toThrow();
    expect(seen).toEqual([]);
  });

  it('never downgrades to plain HTTP', async () => {
    seen.length = 0;
    const plain = await listen(fakeAdapter(createHttpServer()), 'http');
    await expect(post(mtls(plain.replace('http:', 'https:')))).rejects.toThrow();
    expect(seen).toEqual([]);
  });

  it('presents the rotated workload certificate without a restart', async () => {
    seen.length = 0;
    pki.leaf('instance', 'platform', PLATFORM);
    expect(platformTls.reload()).toBe(true);
    await post(mtls(adapterUrl));
    expect(seen[0]?.clientSerial).toBe(new X509Certificate(platformTls.current.cert).serialNumber);
  });

  it('sends the bearer secret in shared-secret mode only', async () => {
    seen.length = 0;
    const plain = await listen(fakeAdapter(createHttpServer()), 'http');
    await post({ url: plain, security: { mode: 'shared-secret', secret: 's'.repeat(32) } });
    expect(seen).toEqual([expect.objectContaining({ authorization: `Bearer ${'s'.repeat(32)}` })]);
  });
});
