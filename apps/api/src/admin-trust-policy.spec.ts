import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadAdminTrustPolicy } from './admin-trust-policy.js';

const OFFICIAL = {
  issuer: 'https://auth.pilo.sh/platform',
  jwksUri: 'https://auth.pilo.sh/platform/.well-known/jwks.json',
  algorithms: ['ES256', 'EdDSA'],
  audiencePrefix: 'urn:pilo:platform:instance:',
  principalShapes: ['delegated'],
};

const policyFile = (content: unknown) => {
  const file = join(mkdtempSync(join(tmpdir(), 'admin-trust-policy-')), 'policy.json');
  writeFileSync(file, JSON.stringify(content));
  return file;
};

describe('admin trust policy (ADR-013 § 3)', () => {
  it("ships Pilo's policy with the release: delegated tokens of its issuer only", () => {
    expect(loadAdminTrustPolicy()).toEqual(OFFICIAL);
  });

  it.each([
    ['an http issuer', { issuer: 'http://auth.example/platform' }],
    ['an http key source', { jwksUri: 'http://auth.example/jwks.json' }],
    ['a symmetric algorithm', { algorithms: ['HS256'] }],
    ['alg none', { algorithms: ['none'] }],
    ['no algorithm', { algorithms: [] }],
    ['no principal shape', { principalShapes: [] }],
    ['an unknown field', { maxLifetimeSeconds: 3600 }],
  ])('refuses %s', (_case, change) => {
    expect(() => loadAdminTrustPolicy(policyFile({ ...OFFICIAL, ...change }))).toThrow();
  });
});
