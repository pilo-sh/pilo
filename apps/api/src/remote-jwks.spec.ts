import { exportJWK, generateKeyPair, type JWK } from 'jose';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  JWKS_MAX_AGE_MS,
  JWKS_MAX_BYTES,
  JWKS_MAX_STALE_MS,
  JWKS_REFETCH_COOLDOWN_MS,
} from './api.constants.js';
import { RemoteJwks } from './remote-jwks.js';

const URI = 'https://issuer.test/platform/jwks.json';
let key1: JWK;
let key2: JWK;

const jwksResponse = (...keys: JWK[]) => new Response(JSON.stringify({ keys }), { status: 200 });

beforeAll(async () => {
  key1 = { ...(await exportJWK((await generateKeyPair('ES256')).publicKey)), kid: 'key-1' };
  key2 = { ...(await exportJWK((await generateKeyPair('ES256')).publicKey)), kid: 'key-2' };
});

// A clock the test moves, and an issuer whose answers the test chooses.
const setup = () => {
  let time = 1_000_000;
  const fetchImpl = vi.fn<typeof fetch>();
  const jwks = new RemoteJwks(URI, fetchImpl, () => time);
  return { jwks, fetchImpl, advance: (ms: number) => (time += ms) };
};

describe('RemoteJwks (ADR-013 § 3)', () => {
  it('fetches the policy URL once, without following redirects, then serves from cache', async () => {
    const { jwks, fetchImpl } = setup();
    fetchImpl.mockResolvedValue(jwksResponse(key1));
    expect(await jwks.keySet('key-1')).toBeDefined();
    expect(await jwks.keySet('key-1')).toBeDefined();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0]?.[0]).toBe(URI);
    expect(fetchImpl.mock.calls[0]?.[1]).toMatchObject({ redirect: 'error' });
  });

  it('refetches on an unknown kid, at most once per cooldown', async () => {
    const { jwks, fetchImpl, advance } = setup();
    fetchImpl.mockResolvedValue(jwksResponse(key1));
    await jwks.keySet('key-1');
    advance(JWKS_REFETCH_COOLDOWN_MS);
    await jwks.keySet('key-2');
    await jwks.keySet('key-2');
    expect(fetchImpl).toHaveBeenCalledTimes(2);

    fetchImpl.mockResolvedValue(jwksResponse(key1, key2));
    advance(JWKS_REFETCH_COOLDOWN_MS);
    await jwks.keySet('key-2');
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('refreshes stale keys, so that a key the issuer removed stops being trusted', async () => {
    const { jwks, fetchImpl, advance } = setup();
    fetchImpl.mockResolvedValue(jwksResponse(key1));
    await jwks.keySet('key-1');
    fetchImpl.mockResolvedValue(jwksResponse(key2));
    advance(JWKS_MAX_AGE_MS);
    await jwks.keySet('key-1');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('keeps the last keys while the issuer is unreachable or answers badly', async () => {
    const { jwks, fetchImpl, advance } = setup();
    fetchImpl.mockResolvedValue(jwksResponse(key1));
    const keySet = await jwks.keySet('key-1');
    for (const failure of [
      () => Promise.reject(new Error('ECONNREFUSED')),
      () => Promise.resolve(new Response('oops', { status: 503 })),
      () => Promise.resolve(new Response('not json', { status: 200 })),
      () => Promise.resolve(new Response(JSON.stringify({ nope: [] }), { status: 200 })),
      () => Promise.resolve(new Response('x'.repeat(JWKS_MAX_BYTES + 1), { status: 200 })),
    ]) {
      fetchImpl.mockImplementation(failure);
      advance(JWKS_MAX_AGE_MS);
      // oxlint-disable-next-line no-await-in-loop
      expect(await jwks.keySet('key-1')).toBe(keySet);
    }
  });

  it('fails closed once the keys are older than the maximum stale age', async () => {
    const { jwks, fetchImpl, advance } = setup();
    fetchImpl.mockResolvedValue(jwksResponse(key1));
    await jwks.keySet('key-1');
    fetchImpl.mockRejectedValue(new Error('ECONNREFUSED'));
    advance(JWKS_MAX_STALE_MS - 1);
    expect(await jwks.keySet('key-1')).toBeDefined();
    advance(1);
    expect(await jwks.keySet('key-1')).toBeUndefined();

    // A successful refresh restores it.
    fetchImpl.mockResolvedValue(jwksResponse(key1));
    advance(JWKS_REFETCH_COOLDOWN_MS);
    expect(await jwks.keySet('key-1')).toBeDefined();
  });

  it('has no key set until the issuer answered once: every token is refused', async () => {
    const { jwks, fetchImpl } = setup();
    fetchImpl.mockRejectedValue(new Error('ECONNREFUSED'));
    expect(await jwks.keySet('key-1')).toBeUndefined();
  });

  it('shares one request between concurrent verifications', async () => {
    const { jwks, fetchImpl } = setup();
    fetchImpl.mockResolvedValue(jwksResponse(key1));
    await Promise.all([jwks.keySet('key-1'), jwks.keySet('key-1'), jwks.keySet('key-1')]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
