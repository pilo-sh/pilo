import { createHmac } from 'node:crypto';
import { exportJWK, generateKeyPair, type JWK, SignJWT } from 'jose';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { AdminTokenVerifier } from './admin-token-verifier.js';
import type { AdminTrustPolicy } from './api.types.js';

const POLICY: AdminTrustPolicy = {
  issuer: 'https://issuer.test/platform',
  jwksUri: 'https://issuer.test/platform/jwks.json',
  algorithms: ['ES256', 'EdDSA'],
  audiencePrefix: 'urn:test:platform:instance:',
  principalShapes: ['delegated'],
};
const AUDIENCE = 'urn:test:platform:instance:ins_123';
const ATTACKER_JWKS = 'https://attacker.test/jwks.json';

type SigningKey = Awaited<ReturnType<typeof generateKeyPair>>['privateKey'];

let issuerKey: SigningKey;
let attackerKey: SigningKey;
let publicJwk: JWK;
let attackerJwk: JWK;

const now = () => Math.floor(Date.now() / 1000);
const base64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

// A delegated token of the trusted issuer for ins_123, which each case alters.
const delegatedClaims = (overrides: Record<string, unknown> = {}) => ({
  sub: 'usr_1',
  client_id: 'console-bff',
  act: { sub: 'console-bff' },
  jti: 'tok_1',
  scope: 'admin.billing.read admin.billing.configure',
  ...overrides,
});

interface SignOptions {
  claims?: Record<string, unknown>;
  header?: Record<string, unknown>;
  issuer?: string;
  audience?: string | string[];
  issuedAt?: number;
  expiresAt?: number;
  key?: SigningKey;
}

const sign = (options: SignOptions = {}) => {
  const issuedAt = options.issuedAt ?? now();
  return new SignJWT(options.claims ?? delegatedClaims())
    .setProtectedHeader({ alg: 'ES256', typ: 'at+jwt', kid: 'key-1', ...options.header })
    .setIssuer(options.issuer ?? POLICY.issuer)
    .setAudience(options.audience ?? AUDIENCE)
    .setIssuedAt(issuedAt)
    .setExpirationTime(options.expiresAt ?? issuedAt + 300)
    .sign(options.key ?? issuerKey);
};

// The issuer publishes key-1 at the policy's URL; the attacker publishes its own elsewhere.
const fakeFetch = () =>
  vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    const keys = url === POLICY.jwksUri ? [publicJwk] : url === ATTACKER_JWKS ? [attackerJwk] : [];
    return new Response(JSON.stringify({ keys }), { status: 200 });
  });

const verifier = (
  policy = POLICY,
  fetchImpl = fakeFetch(),
  instanceId: string | null = 'ins_123',
) => new AdminTokenVerifier(policy, instanceId ?? undefined, fetchImpl);

beforeAll(async () => {
  const issuer = await generateKeyPair('ES256');
  issuerKey = issuer.privateKey;
  publicJwk = { ...(await exportJWK(issuer.publicKey)), kid: 'key-1', alg: 'ES256' };
  const attacker = await generateKeyPair('ES256');
  attackerKey = attacker.privateKey;
  attackerJwk = { ...(await exportJWK(attacker.publicKey)), kid: 'key-1', alg: 'ES256' };
});

describe('AdminTokenVerifier (ADR-013 § 5)', () => {
  it('accepts a delegated token of the trusted issuer for this instance', async () => {
    await expect(verifier().verify(await sign())).resolves.toEqual({
      shape: 'delegated',
      issuer: POLICY.issuer,
      subject: 'usr_1',
      clientId: 'console-bff',
      actor: 'console-bff',
      audience: AUDIENCE,
      tokenId: 'tok_1',
      scopes: ['admin.billing.read', 'admin.billing.configure'],
    });
  });

  it('refuses an audience list, even one containing this instance: one token, one instance', async () => {
    for (const audience of [[AUDIENCE, 'urn:test:platform:instance:ins_456'], [AUDIENCE]]) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(verifier().verify(await sign({ audience }))).resolves.toBeUndefined();
    }
  });

  it.each([
    ['another issuer', { issuer: 'https://other.test/platform' }],
    ['another instance', { audience: 'urn:test:platform:instance:ins_456' }],
    ['an audience outside the policy', { audience: 'ins_123' }],
    ['an expired token', { issuedAt: now() - 600, expiresAt: now() - 120 }],
    ['an iat in the future', { issuedAt: now() + 300, expiresAt: now() + 600 }],
    ['a lifetime above 10 minutes', { issuedAt: now(), expiresAt: now() + 601 }],
    ['a wrong typ', { header: { typ: 'JWT' } }],
    ['no typ', { header: { typ: undefined } }],
    ['no kid', { header: { kid: undefined } }],
    ['an unknown kid', { header: { kid: 'key-2' } }],
    ['a bad signature', { attacker: true }],
    ['no client_id', { claims: delegatedClaims({ client_id: undefined }) }],
    ['no jti', { claims: delegatedClaims({ jti: undefined }) }],
    ['no sub', { claims: delegatedClaims({ sub: undefined }) }],
    ['no scope', { claims: delegatedClaims({ scope: undefined }) }],
    ['an actor that is the subject', { claims: delegatedClaims({ sub: 'console-bff' }) }],
    ['a person without actor', { claims: delegatedClaims({ act: undefined }) }],
    ['a malformed actor', { claims: delegatedClaims({ act: 'console-bff' }) }],
    [
      'an actor other than the client',
      { claims: delegatedClaims({ act: { sub: 'other-service' } }) },
    ],
    [
      'a chain of actors',
      { claims: delegatedClaims({ act: { sub: 'console-bff', act: { sub: 'upstream' } } }) },
    ],
  ] as [string, SignOptions & { attacker?: boolean }][])('refuses %s', async (_case, options) => {
    const { attacker, ...signOptions } = options;
    const token = await sign({ ...signOptions, ...(attacker ? { key: attackerKey } : {}) });
    await expect(verifier().verify(token)).resolves.toBeUndefined();
  });

  it('refuses a token signed with alg none or a symmetric algorithm', async () => {
    const claims = {
      ...delegatedClaims(),
      iss: POLICY.issuer,
      aud: AUDIENCE,
      iat: now(),
      exp: now() + 300,
    };
    const unsigned = `${base64url({ alg: 'none', typ: 'at+jwt', kid: 'key-1' })}.${base64url(claims)}.`;
    const hmacInput = `${base64url({ alg: 'HS256', typ: 'at+jwt', kid: 'key-1' })}.${base64url(claims)}`;
    // HMAC keyed with the issuer's public key: the classic algorithm confusion.
    const hmac = `${hmacInput}.${createHmac('sha256', JSON.stringify(publicJwk)).update(hmacInput).digest('base64url')}`;
    await expect(verifier().verify(unsigned)).resolves.toBeUndefined();
    await expect(verifier().verify(hmac)).resolves.toBeUndefined();
    await expect(verifier().verify('not-a-token')).resolves.toBeUndefined();
  });

  it('never follows a key URL chosen by the token', async () => {
    const fetchImpl = fakeFetch();
    const token = await sign({
      key: attackerKey,
      header: { jku: ATTACKER_JWKS, x5u: ATTACKER_JWKS },
      claims: { ...delegatedClaims(), jwks_uri: ATTACKER_JWKS },
    });
    await expect(verifier(POLICY, fetchImpl).verify(token)).resolves.toBeUndefined();
    expect(fetchImpl.mock.calls.map(([url]) => String(url))).toEqual([POLICY.jwksUri]);
  });

  it('accepts a machine principal only when the policy does', async () => {
    const machine = await sign({
      claims: { sub: 'ci-bot', client_id: 'ci-bot', jti: 'tok_2', scope: 'admin.catalog.read' },
    });
    await expect(verifier().verify(machine)).resolves.toBeUndefined();
    await expect(
      verifier({ ...POLICY, principalShapes: ['delegated', 'machine'] }).verify(machine),
    ).resolves.toEqual({
      shape: 'machine',
      issuer: POLICY.issuer,
      subject: 'ci-bot',
      clientId: 'ci-bot',
      audience: AUDIENCE,
      tokenId: 'tok_2',
      scopes: ['admin.catalog.read'],
    });
  });

  it('refuses an algorithm outside the policy', async () => {
    const token = await sign();
    await expect(verifier({ ...POLICY, algorithms: ['EdDSA'] }).verify(token)).resolves.toBe(
      undefined,
    );
  });

  it('accepts no token without an instance identity', async () => {
    const fetchImpl = fakeFetch();
    await expect(verifier(POLICY, fetchImpl, null).verify(await sign())).resolves.toBe(undefined);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
