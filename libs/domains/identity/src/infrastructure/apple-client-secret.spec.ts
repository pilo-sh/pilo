import { generateKeyPairSync, verify } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { appleClientSecret } from './apple-client-secret.js';

describe('appleClientSecret', () => {
  it('signs an ES256 JWT Apple accepts as client secret', () => {
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const now = new Date('2026-10-01T10:00:00Z');
    const jwt = appleClientSecret({
      teamId: 'ABCDE12345',
      keyId: 'KEY1234567',
      clientId: 'com.example.signin',
      privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
      now,
    });
    const [header, payload, signature] = jwt.split('.') as [string, string, string];
    expect(JSON.parse(Buffer.from(header, 'base64url').toString())).toEqual({
      alg: 'ES256',
      kid: 'KEY1234567',
    });
    expect(JSON.parse(Buffer.from(payload, 'base64url').toString())).toEqual({
      iss: 'ABCDE12345',
      iat: now.getTime() / 1000,
      exp: now.getTime() / 1000 + 7 * 24 * 3600,
      aud: 'https://appleid.apple.com',
      sub: 'com.example.signin',
    });
    expect(
      verify(
        'sha256',
        Buffer.from(`${header}.${payload}`),
        { key: publicKey, dsaEncoding: 'ieee-p1363' },
        Buffer.from(signature, 'base64url'),
      ),
    ).toBe(true);
  });
});
