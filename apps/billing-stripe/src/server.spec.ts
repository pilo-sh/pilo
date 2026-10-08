import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PROTOCOL_HEADER } from '@pilo-platform/billing-provider-protocol';
import { AdapterError } from './adapter-error.js';
import { createAdapterServer } from './server.js';

const SECRET = 'adapter-secret-0123456789abcdef0123456789';
const credentials = { apiSecret: 'sk_test', webhookSecret: 'whsec' };
const logs: Record<string, unknown>[] = [];
const server = createAdapterServer({
  security: { mode: 'shared-secret', secret: SECRET },
  log: (entry) => logs.push(entry),
  handlers: {
    provider: 'fake',
    capabilities: ['checkout.redirect'],
    handle: (operation, request) => {
      if (operation === 'verifyCredentials') {
        if (request.credentials.apiSecret !== 'sk_test') {
          throw new AdapterError('CREDENTIALS_REJECTED');
        }
        return { externalAccountId: 'acct_1' } as never;
      }
      if (operation === 'retrievePrice') {
        throw new AdapterError('PROVIDER_UNAVAILABLE', 'api_error');
      }
      // A handler answering outside the protocol.
      throw new Error('boom');
    },
  },
});
let base = '';

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

const call = (
  path: string,
  init: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
) =>
  fetch(`${base}${path}`, {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
    headers: {
      authorization: `Bearer ${SECRET}`,
      [PROTOCOL_HEADER]: 'v1',
      'content-type': 'application/json',
      ...init.headers,
    },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });

describe('adapter protocol server', () => {
  it('serves liveness without authentication, and nothing else', async () => {
    expect((await fetch(`${base}/health/live`)).status).toBe(200);
    const anonymous = await fetch(`${base}/v1/describe`);
    expect(anonymous.status).toBe(401);
    expect(await anonymous.json()).toEqual({ error: { code: 'UNAUTHORIZED' } });
    expect((await call('/v1/describe', { headers: { authorization: 'Bearer nope' } })).status).toBe(
      401,
    );
  });

  it('describes itself and refuses another protocol version', async () => {
    const described = await call('/v1/describe');
    expect(described.headers.get(PROTOCOL_HEADER)).toBe('v1');
    expect(await described.json()).toEqual({
      protocol: 'billing-provider',
      protocolVersion: 'v1',
      provider: 'fake',
      capabilities: ['checkout.redirect'],
    });
    const v2 = await call('/v1/describe', { headers: { [PROTOCOL_HEADER]: 'v2' } });
    expect(await v2.json()).toEqual({ error: { code: 'UNSUPPORTED_PROTOCOL' } });
  });

  it('validates requests against the protocol and translates errors', async () => {
    const ok = await call('/v1/operations/verifyCredentials', { body: { credentials } });
    expect(await ok.json()).toEqual({ result: { externalAccountId: 'acct_1' } });
    const rejected = await call('/v1/operations/verifyCredentials', {
      body: { credentials: { ...credentials, apiSecret: 'sk_wrong' } },
    });
    expect([rejected.status, await rejected.json()]).toEqual([
      422,
      { error: { code: 'CREDENTIALS_REJECTED' } },
    ]);
    const unavailable = await call('/v1/operations/retrievePrice', {
      body: { credentials, externalPriceId: 'price_1' },
    });
    expect([unavailable.status, await unavailable.json()]).toEqual([
      502,
      { error: { code: 'PROVIDER_UNAVAILABLE', providerErrorType: 'api_error' } },
    ]);
    const unexpected = await call('/v1/operations/retrieveCheckout', {
      body: { credentials, externalCheckoutId: 'cs_1' },
    });
    expect(await unexpected.json()).toEqual({
      error: { code: 'PROVIDER_UNAVAILABLE', providerErrorType: 'adapter_error' },
    });
    const invalid = await call('/v1/operations/retrievePrice', {
      body: { credentials, externalPriceId: 'price_1', extra: true },
    });
    expect([invalid.status, await invalid.json()]).toEqual([
      400,
      { error: { code: 'INVALID_REQUEST' } },
    ]);
    const unknown = await call('/v1/operations/chargeCard', { body: { credentials } });
    expect([unknown.status, await unknown.json()]).toEqual([
      404,
      { error: { code: 'UNKNOWN_OPERATION' } },
    ]);
  });

  it('never logs request bodies (they carry provider credentials)', () => {
    expect(JSON.stringify(logs)).not.toContain('sk_test');
    expect(logs.at(-1)).toMatchObject({ method: 'POST', status: 404 });
  });

  it('never logs the bearer secret, query strings nor handler errors (#70)', async () => {
    const SENTINEL = 'sentinel-server-c4e8';
    await call(`/v1/operations/retrievePrice?token=${SENTINEL}`, {
      body: { credentials: { apiSecret: SENTINEL, webhookSecret: SENTINEL }, priceId: SENTINEL },
    });
    await call(`/v1/operations/createCheckout?x=${SENTINEL}`, {
      body: { credentials, sale: SENTINEL },
    });
    const logged = JSON.stringify(logs);
    expect(logged).not.toContain(SENTINEL);
    expect(logged).not.toContain(SECRET);
    expect(logs.at(-1)).toMatchObject({ method: 'POST', path: '/v1/operations/createCheckout' });
  });
});
