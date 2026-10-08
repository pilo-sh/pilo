import { X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { request as httpsRequest } from 'node:https';
import type { AddressInfo } from 'node:net';
import type { TLSSocket } from 'node:tls';
import { PROTOCOL_HEADER } from '@pilo-platform/billing-provider-protocol';
import { createTestPki, type TestWorkloadFiles } from '@pilo-platform/testing';
import { ReloadingTlsMaterial } from '@pilo-platform/workload-tls';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createAdapterServer } from './server.js';

const PLATFORM = 'urn:test:ins_1:platform';
const ADAPTER = 'urn:test:ins_1:billing-stripe';

const pki = createTestPki();
pki.ca('instance');
pki.ca('elsewhere');
const adapterFiles = pki.leaf('instance', 'adapter', ADAPTER);
const platform = pki.leaf('instance', 'platform', PLATFORM);
const material = new ReloadingTlsMaterial(adapterFiles);
const logs: Record<string, unknown>[] = [];
const handle = vi.fn(() => ({ externalAccountId: 'acct_1' }) as never);
const server = createAdapterServer({
  security: { mode: 'mtls', tls: material, peerIdentity: PLATFORM },
  log: (entry) => logs.push(entry),
  handlers: { provider: 'fake', capabilities: [], handle },
});
let port = 0;

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as AddressInfo).port;
});
afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  material.close();
  pki.remove();
});

// A call as a client holding `client` (or no certificate), trusting the instance CA.
function call(
  client: TestWorkloadFiles | null,
  init: { path?: string; method?: string; headers?: Record<string, string>; body?: unknown } = {},
): Promise<{ status: number; body: unknown; serverSerial: string | undefined }> {
  return new Promise((resolve, reject) => {
    const outgoing = httpsRequest(
      {
        host: '127.0.0.1',
        port,
        path: init.path ?? '/v1/describe',
        method: init.method ?? 'GET',
        headers: { [PROTOCOL_HEADER]: 'v1', 'content-type': 'application/json', ...init.headers },
        ca: readFileSync(adapterFiles.trustFile),
        ...(client
          ? { cert: readFileSync(client.certFile), key: readFileSync(client.keyFile) }
          : {}),
        agent: false,
      },
      (response) => {
        const serverSerial = (response.socket as TLSSocket).getPeerX509Certificate()?.serialNumber;
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () =>
          resolve({
            status: response.statusCode ?? 0,
            body: JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown,
            serverSerial,
          }),
        );
      },
    );
    outgoing.on('error', reject);
    outgoing.end(init.body === undefined ? undefined : JSON.stringify(init.body));
  });
}

describe('adapter protocol server in mtls mode', () => {
  it('serves the caller with the expected identity, without any bearer secret', async () => {
    expect(await call(platform)).toMatchObject({
      status: 200,
      body: { protocol: 'billing-provider', provider: 'fake' },
    });
    expect(
      await call(platform, {
        path: '/v1/operations/verifyCredentials',
        method: 'POST',
        body: { credentials: { apiSecret: 'sk', webhookSecret: 'wh' } },
      }),
    ).toMatchObject({ status: 200, body: { result: { externalAccountId: 'acct_1' } } });
  });

  it('closes a connection without a client certificate, even with a bearer secret', async () => {
    await expect(call(null)).rejects.toThrow();
    await expect(call(null, { path: '/health/live' })).rejects.toThrow();
    await expect(call(null, { headers: { authorization: 'Bearer anything' } })).rejects.toThrow();
  });

  it('closes a connection from another CA, even with the expected identity', async () => {
    await expect(call(pki.leaf('elsewhere', 'impostor', PLATFORM))).rejects.toThrow();
  });

  it('closes a connection with another identity before reading its request', async () => {
    handle.mockClear();
    logs.length = 0;
    for (const identity of [ADAPTER, `${PLATFORM}/`, 'urn:test:ins_2:platform', null]) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(
        call(pki.leaf('instance', 'other', identity), {
          path: '/v1/operations/verifyCredentials',
          method: 'POST',
          body: { credentials: { apiSecret: 'sk', webhookSecret: 'wh' } },
        }),
      ).rejects.toThrow();
    }
    expect(handle).not.toHaveBeenCalled();
    expect(logs).toContainEqual({ message: 'Connection refused: unexpected peer identity' });
    expect(logs.some((entry) => 'status' in entry)).toBe(false);
  });

  it('presents a rotated certificate without a restart', async () => {
    const before = (await call(platform)).serverSerial;
    pki.leaf('instance', 'adapter', ADAPTER);
    expect(material.reload()).toBe(true);
    const after = (await call(platform)).serverSerial;
    expect(after).not.toBe(before);
    expect(after).toBe(new X509Certificate(material.current.cert).serialNumber);
  });
});
