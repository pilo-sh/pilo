import { describe, expect, it } from 'vitest';
import {
  ApiKeyNotFoundError,
  ApiKeyScopeNotGrantableError,
  ApiKeyScopeUnknownError,
} from '../domain/errors.js';
import { AuthenticateApiKey } from './authenticate-api-key.js';
import { CreateApiKey } from './create-api-key.js';
import { GetApiKey } from './get-api-key.js';
import { RevokeApiKey } from './revoke-api-key.js';
import { FakeApiKeySecrets, FakeDataScopes, InMemoryApiKeys } from './testing.js';

const ALL = ['users.act', 'usage.write', 'usage.read', 'projects.read', 'projects.write'];

function setup(start = new Date('2026-10-01T10:00:00Z')) {
  let now = start;
  const clock = () => now;
  const apiKeys = new InMemoryApiKeys();
  const secrets = new FakeApiKeySecrets();
  const dataScopes = new FakeDataScopes({ notes: 'usable', archive: 'deprecated' });
  return {
    apiKeys,
    dataScopes,
    advance: (ms: number) => {
      now = new Date(now.getTime() + ms);
    },
    create: new CreateApiKey(apiKeys, secrets, dataScopes, clock),
    revoke: new RevokeApiKey(apiKeys, clock),
    authenticate: new AuthenticateApiKey(apiKeys, secrets, clock),
    get: new GetApiKey(apiKeys),
  };
}

describe('API key use cases', () => {
  it('returns the secret once and stores only its hash', async () => {
    const { create, apiKeys } = setup();
    const { apiKey, secret } = await create.execute({
      name: 'Acme BFF',
      scopes: ['users.act'],
      grantableScopes: ALL,
    });
    expect(apiKey.id).toMatch(/^key_/);
    const stored = apiKeys.rows.get(apiKey.id);
    expect(stored?.hash).toBe(`hash(${secret})`);
    expect(JSON.stringify(stored)).not.toContain(`"${secret}"`);
  });

  it('authenticates an active key and rejects unknown or revoked keys', async () => {
    const { create, revoke, authenticate } = setup();
    const { apiKey, secret } = await create.execute({
      name: 'BFF',
      scopes: ['users.act'],
      grantableScopes: ALL,
    });
    expect(await authenticate.execute(secret)).toEqual({
      apiKey: expect.objectContaining({ id: apiKey.id }),
      applicationId: 'app_00000000000000000000000000',
    });
    expect(await authenticate.execute('sk_unknown')).toBeNull();
    await revoke.execute({ id: apiKey.id });
    expect(await authenticate.execute(secret)).toBeNull();
  });

  it('looks a key up by id, revoked or not', async () => {
    const { create, revoke, get } = setup();
    const { apiKey } = await create.execute({
      name: 'Worker',
      scopes: ['users.act'],
      grantableScopes: ALL,
    });
    expect((await get.execute({ apiKeyId: apiKey.id }))?.isActive).toBe(true);
    await revoke.execute({ id: apiKey.id });
    expect((await get.execute({ apiKeyId: apiKey.id }))?.isActive).toBe(false);
    expect(await get.execute({ apiKeyId: 'key_unknown' })).toBeNull();
  });

  it('refreshes lastUsedAt at most every five minutes', async () => {
    const { create, authenticate, apiKeys, advance } = setup();
    const { apiKey, secret } = await create.execute({
      name: 'BFF',
      scopes: ['users.act'],
      grantableScopes: ALL,
    });
    await authenticate.execute(secret);
    const firstUse = apiKeys.rows.get(apiKey.id)?.lastUsedAt;
    advance(60_000);
    await authenticate.execute(secret);
    expect(apiKeys.rows.get(apiKey.id)?.lastUsedAt).toEqual(firstUse);
    advance(5 * 60_000);
    await authenticate.execute(secret);
    expect(apiKeys.rows.get(apiKey.id)?.lastUsedAt).not.toEqual(firstUse);
  });

  it('refuses an expired key, and keeps it active in the list', async () => {
    const { create, authenticate, get, advance } = setup();
    const { apiKey, secret } = await create.execute({
      name: 'Short-lived',
      scopes: ['usage.write'],
      expiresAt: new Date('2026-10-01T11:00:00Z'),
      grantableScopes: ALL,
    });
    expect(await authenticate.execute(secret)).not.toBeNull();
    advance(60 * 60_000);
    expect(await authenticate.execute(secret)).toBeNull();
    expect((await get.execute({ apiKeyId: apiKey.id }))?.isActive).toBe(true);
  });

  it('holds only the scopes it was created with', async () => {
    const { create, authenticate } = setup();
    const { secret } = await create.execute({
      name: 'Usage',
      scopes: ['usage.write'],
      grantableScopes: ALL,
    });
    const apiKey = (await authenticate.execute(secret))?.apiKey;
    expect(apiKey?.allows('usage.write')).toBe(true);
    expect(apiKey?.allows('usage.read')).toBe(false);
    expect(apiKey?.allows('users.act')).toBe(false);
  });

  it('delegates only the scopes the admin credential may grant, whoever calls', async () => {
    const { create, apiKeys } = setup();
    await expect(
      create.execute({
        name: 'Too much',
        scopes: ['projects.read', 'projects.write'],
        grantableScopes: ['projects.read'],
      }),
    ).rejects.toThrow(ApiKeyScopeNotGrantableError);
    await expect(
      create.execute({ name: 'Nothing', scopes: ['users.act'], grantableScopes: [] }),
    ).rejects.toThrow(/users\.act/);
    expect(apiKeys.rows.size).toBe(0);
    const { apiKey } = await create.execute({
      name: 'Read',
      scopes: ['projects.read'],
      grantableScopes: ['projects.read'],
    });
    expect(apiKey.toState().scopes).toEqual(['projects.read']);
  });

  it('fails to revoke an unknown key', async () => {
    const { revoke } = setup();
    await expect(revoke.execute({ id: 'key_missing' })).rejects.toThrow(ApiKeyNotFoundError);
  });
});

const request = (scopes: string[], grantableScopes: string[], everyDataScope = false) =>
  setup().create.execute({ name: 'Provisioning', scopes, grantableScopes, everyDataScope });

describe('API keys holding application data scopes (ADR-014 § 5)', () => {
  it('grants a data scope of a usable collection through its own delegation scope', async () => {
    const { apiKey } = await request(
      ['data.notes.read', 'users.act'],
      ['data.notes.read', 'users.act'],
    );
    expect(apiKey.toState().scopes).toEqual(['data.notes.read', 'users.act']);
    expect(apiKey.allows('data.notes.read')).toBe(true);
    // Read never implies write; one collection's scope never reaches another.
    expect(apiKey.allows('data.notes.write')).toBe(false);
    expect(apiKey.allows('data.other.read')).toBe(false);
  });

  it('refuses a data scope the credential may not delegate, before looking up any collection', async () => {
    const { create, dataScopes } = setup();
    for (const [scopes, grantableScopes] of [
      [['data.notes.write'], ['data.notes.read']],
      [['data.missing.read'], []],
      [['data.archive.read'], []],
      // One refused scope refuses the request, however usable the others are.
      [['data.notes.read', 'data.missing.write'], ['data.notes.read']],
    ] as const) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(
        create.execute({ name: 'Provisioning', scopes, grantableScopes }),
        scopes.join(' '),
      ).rejects.toThrow(ApiKeyScopeNotGrantableError);
    }
    expect(dataScopes.lookups).toEqual([]);
  });

  it('refuses a data scope of an unknown or deprecated collection, even when delegable', async () => {
    for (const scope of ['data.missing.read', 'data.archive.read']) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(request([scope], [scope]), scope).rejects.toThrow(ApiKeyScopeUnknownError);
      // oxlint-disable-next-line no-await-in-loop
      await expect(request([scope], [], true), scope).rejects.toThrow(ApiKeyScopeUnknownError);
    }
  });

  it('lets the transitional admin secret delegate the data scopes of usable collections', async () => {
    const { apiKey } = await request(['data.notes.write'], ['users.act'], true);
    expect(apiKey.toState().scopes).toEqual(['data.notes.write']);
    // Every data scope, never every static one.
    await expect(request(['usage.write'], [], true)).rejects.toThrow(ApiKeyScopeNotGrantableError);
  });
});
