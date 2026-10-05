import { describe, expect, it } from 'vitest';
import { ApiKeyNotFoundError } from '../domain/errors.js';
import { AuthenticateApiKey } from './authenticate-api-key.js';
import { CreateApiKey } from './create-api-key.js';
import { GetApiKey } from './get-api-key.js';
import { RevokeApiKey } from './revoke-api-key.js';
import { FakeApiKeySecrets, InMemoryApiKeys } from './testing.js';

function setup(start = new Date('2026-10-01T10:00:00Z')) {
  let now = start;
  const clock = () => now;
  const apiKeys = new InMemoryApiKeys();
  const secrets = new FakeApiKeySecrets();
  return {
    apiKeys,
    advance: (ms: number) => {
      now = new Date(now.getTime() + ms);
    },
    create: new CreateApiKey(apiKeys, secrets, clock),
    revoke: new RevokeApiKey(apiKeys, clock),
    authenticate: new AuthenticateApiKey(apiKeys, secrets, clock),
    get: new GetApiKey(apiKeys),
  };
}

describe('API key use cases', () => {
  it('returns the secret once and stores only its hash', async () => {
    const { create, apiKeys } = setup();
    const { apiKey, secret } = await create.execute({ name: 'Pilo BFF' });
    expect(apiKey.id).toMatch(/^key_/);
    const stored = apiKeys.rows.get(apiKey.id);
    expect(stored?.hash).toBe(`hash(${secret})`);
    expect(JSON.stringify(stored)).not.toContain(`"${secret}"`);
  });

  it('authenticates an active key and rejects unknown or revoked keys', async () => {
    const { create, revoke, authenticate } = setup();
    const { apiKey, secret } = await create.execute({ name: 'BFF' });
    expect((await authenticate.execute(secret))?.id).toBe(apiKey.id);
    expect(await authenticate.execute('sk_unknown')).toBeNull();
    await revoke.execute({ id: apiKey.id });
    expect(await authenticate.execute(secret)).toBeNull();
  });

  it('looks a key up by id, revoked or not', async () => {
    const { create, revoke, get } = setup();
    const { apiKey } = await create.execute({ name: 'Worker' });
    expect((await get.execute({ apiKeyId: apiKey.id }))?.isActive).toBe(true);
    await revoke.execute({ id: apiKey.id });
    expect((await get.execute({ apiKeyId: apiKey.id }))?.isActive).toBe(false);
    expect(await get.execute({ apiKeyId: 'key_unknown' })).toBeNull();
  });

  it('refreshes lastUsedAt at most every five minutes', async () => {
    const { create, authenticate, apiKeys, advance } = setup();
    const { apiKey, secret } = await create.execute({ name: 'BFF' });
    await authenticate.execute(secret);
    const firstUse = apiKeys.rows.get(apiKey.id)?.lastUsedAt;
    advance(60_000);
    await authenticate.execute(secret);
    expect(apiKeys.rows.get(apiKey.id)?.lastUsedAt).toEqual(firstUse);
    advance(5 * 60_000);
    await authenticate.execute(secret);
    expect(apiKeys.rows.get(apiKey.id)?.lastUsedAt).not.toEqual(firstUse);
  });

  it('fails to revoke an unknown key', async () => {
    const { revoke } = setup();
    await expect(revoke.execute({ id: 'key_missing' })).rejects.toThrow(ApiKeyNotFoundError);
  });
});
