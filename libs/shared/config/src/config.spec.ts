import { describe, expect, it } from 'vitest';
import { loadApiConfig, loadDatabaseConfig, loadInstanceId, loadWorkerConfig } from './config.js';
import { InvalidConfigError } from './config.errors.js';

const ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
const validEnv = {
  DATABASE_URL: 'postgres://user:pass@localhost:5432/db',
  ADMIN_SECRET: 'x'.repeat(32),
  AUTH_SECRET: 'a'.repeat(32),
  ENCRYPTION_KEY,
};

// An operated instance: the operator key and the platform of its console, together.
const OPERATOR_KEY = 'o'.repeat(32);
const operatedEnv = {
  ...validEnv,
  OPERATOR_API_KEY: OPERATOR_KEY,
  CONSOLE_PLATFORM_URL: 'https://platform.example.com/v1',
};

const loadWithShortSecret = () => loadApiConfig({ ...validEnv, ADMIN_SECRET: 'short-secret' });

describe('loadApiConfig', () => {
  it('applies defaults', () => {
    expect(loadApiConfig(validEnv)).toEqual({
      nodeEnv: 'development',
      instanceId: undefined,
      port: 3000,
      instanceMode: 'self-hosted',
      logLevel: 'log',
      database: { url: validEnv.DATABASE_URL, poolMax: 10 },
      jobs: { databaseUrl: validEnv.DATABASE_URL, poolMax: 2 },
      encryptionKey: Buffer.alloc(32, 7),
      adminSecret: validEnv.ADMIN_SECRET,
      authSecret: validEnv.AUTH_SECRET,
      apiDocsEnabled: true,
      consoleHost: undefined,
    });
  });

  it("reads the console's platform as an HTTPS address without a trailing slash (#379)", () => {
    expect(loadApiConfig(validEnv).consolePlatformUrl).toBeUndefined();
    for (const url of ['https://platform.example.com', 'https://example.com/platform/v1']) {
      expect(loadApiConfig({ ...operatedEnv, CONSOLE_PLATFORM_URL: url }).consolePlatformUrl).toBe(
        url,
      );
    }
    for (const url of [
      'http://example.com/platform',
      'example.com/platform',
      'javascript:alert(1)',
      'https://example.com/',
      'https://example.com/platform/',
      'https://example.com/platform?key=1',
      'https://example.com/platform#part',
      'https://user:secret@example.com/platform',
    ]) {
      expect(() => loadApiConfig({ ...operatedEnv, CONSOLE_PLATFORM_URL: url }), url).toThrow(
        /CONSOLE_PLATFORM_URL/,
      );
    }
  });

  it('reads a configured setup token of 32 characters or more (#318)', () => {
    expect(loadApiConfig(validEnv).setupToken).toBeUndefined();
    const token = 'a'.repeat(32);
    expect(loadApiConfig({ ...validEnv, SETUP_TOKEN: token }).setupToken).toBe(token);
    expect(() => loadApiConfig({ ...validEnv, SETUP_TOKEN: 'short' })).toThrow(/SETUP_TOKEN/);
  });

  it('reads the console host as a host name alone', () => {
    expect(loadApiConfig({ ...validEnv, CONSOLE_HOST: 'admin.example.com' }).consoleHost).toBe(
      'admin.example.com',
    );
    for (const host of [
      'https://admin.example.com',
      'admin.example.com:8443',
      'admin.example.com/',
      'Admin.Example.com',
      'admin..example.com',
      '',
    ]) {
      expect(() => loadApiConfig({ ...validEnv, CONSOLE_HOST: host }), host).toThrow(
        /CONSOLE_HOST/,
      );
    }
  });

  it('disables the API reference in production by default', () => {
    expect(loadApiConfig({ ...validEnv, NODE_ENV: 'production' }).apiDocsEnabled).toBe(false);
    expect(
      loadApiConfig({ ...validEnv, NODE_ENV: 'production', API_DOCS_ENABLED: 'true' })
        .apiDocsEnabled,
    ).toBe(true);
  });

  it('rejects a short admin secret without echoing its value', () => {
    expect(loadWithShortSecret).toThrow(InvalidConfigError);
    expect(loadWithShortSecret).toThrow(/ADMIN_SECRET/);
    expect(loadWithShortSecret).not.toThrow(/short-secret/);
  });

  it('accepts no admin secret: console sessions and admin keys only', () => {
    const { ADMIN_SECRET: _admin, ...env } = validEnv;
    expect(loadApiConfig(env).adminSecret).toBeUndefined();
  });

  it('reads an operator key of 32 characters or more, distinct from the admin secret', () => {
    expect(loadApiConfig(validEnv).operatorApiKey).toBeUndefined();
    expect(loadApiConfig(operatedEnv).operatorApiKey).toBe(OPERATOR_KEY);
    const short = () => loadApiConfig({ ...operatedEnv, OPERATOR_API_KEY: 'short-operator-key' });
    expect(short).toThrow(/OPERATOR_API_KEY/);
    expect(short).not.toThrow(/short-operator-key/);
    expect(() =>
      loadApiConfig({ ...operatedEnv, OPERATOR_API_KEY: validEnv.ADMIN_SECRET }),
    ).toThrow(/OPERATOR_API_KEY/);
  });

  it('names the instance operated with an operator key, self-hosted without (ADR-022 § 8)', () => {
    expect(loadApiConfig(validEnv).instanceMode).toBe('self-hosted');
    expect(loadApiConfig(operatedEnv).instanceMode).toBe('operated');
  });

  it('refuses a mode that contradicts the operator key (#393)', () => {
    expect(loadApiConfig({ ...operatedEnv, INSTANCE_MODE: 'operated' }).instanceMode).toBe(
      'operated',
    );
    expect(loadApiConfig({ ...validEnv, INSTANCE_MODE: 'self-hosted' }).instanceMode).toBe(
      'self-hosted',
    );
    expect(() => loadApiConfig({ ...operatedEnv, INSTANCE_MODE: 'self-hosted' })).toThrow(
      /INSTANCE_MODE/,
    );
    // The API of an operated instance holds the key: the mode alone is not enough for it.
    expect(() => loadApiConfig({ ...validEnv, INSTANCE_MODE: 'operated' })).toThrow(
      /OPERATOR_API_KEY/,
    );
    expect(() => loadApiConfig({ ...validEnv, INSTANCE_MODE: 'cloud' })).toThrow(/INSTANCE_MODE/);
  });

  it('takes the operator key and the console platform together or not at all (#387)', () => {
    const { CONSOLE_PLATFORM_URL: _platform, ...keyAlone } = operatedEnv;
    const { OPERATOR_API_KEY: _key, ...platformAlone } = operatedEnv;
    expect(() => loadApiConfig(keyAlone)).toThrow(/CONSOLE_PLATFORM_URL/);
    expect(() => loadApiConfig(platformAlone)).toThrow(/OPERATOR_API_KEY/);
    // Neither names the secret it has.
    expect(() => loadApiConfig(keyAlone)).not.toThrow(new RegExp(OPERATOR_KEY));
  });

  it('refuses a setup token on an operated instance, which has no first run (#385)', () => {
    expect(() => loadApiConfig({ ...operatedEnv, SETUP_TOKEN: 's'.repeat(40) })).toThrow(
      /SETUP_TOKEN/,
    );
  });

  it('reads the instance identifier, restricted to URN-safe characters', () => {
    expect(loadApiConfig({ ...validEnv, INSTANCE_ID: 'ins_123' }).instanceId).toBe('ins_123');
    expect(() => loadApiConfig({ ...validEnv, INSTANCE_ID: 'ins 123' })).toThrow(/INSTANCE_ID/);
    expect(() => loadApiConfig({ ...validEnv, INSTANCE_ID: 'ins:123' })).toThrow(/INSTANCE_ID/);
    expect(() => loadApiConfig({ ...validEnv, INSTANCE_ID: '' })).toThrow(/INSTANCE_ID/);
  });

  it('requires a 32-byte base64 encryption key', () => {
    expect(() =>
      loadApiConfig({ ...validEnv, ENCRYPTION_KEY: Buffer.alloc(16).toString('base64') }),
    ).toThrow(/ENCRYPTION_KEY/);
    expect(() => loadApiConfig({ ...validEnv, ENCRYPTION_KEY: 'not base64!' })).toThrow(
      /ENCRYPTION_KEY/,
    );
  });

  it('rejects a non PostgreSQL database URL', () => {
    expect(() => loadApiConfig({ ...validEnv, DATABASE_URL: 'mysql://localhost/db' })).toThrow(
      /DATABASE_URL/,
    );
  });
});

describe('loadWorkerConfig', () => {
  it('does not require the admin secret', () => {
    const { ADMIN_SECRET: _admin, AUTH_SECRET: _auth, ...workerEnv } = validEnv;
    expect(loadWorkerConfig(workerEnv).jobs).toEqual({
      databaseUrl: validEnv.DATABASE_URL,
      poolMax: 2,
    });
  });

  it('learns that the instance is operated without holding the operator key (#393)', () => {
    const { ADMIN_SECRET: _admin, AUTH_SECRET: _auth, ...workerEnv } = validEnv;
    expect(loadWorkerConfig(workerEnv).instanceMode).toBe('self-hosted');
    expect(loadWorkerConfig({ ...workerEnv, INSTANCE_MODE: 'self-hosted' }).instanceMode).toBe(
      'self-hosted',
    );
    expect(loadWorkerConfig({ ...workerEnv, INSTANCE_MODE: 'operated' }).instanceMode).toBe(
      'operated',
    );
    // Given the API's environment, the key's presence says it too.
    expect(loadWorkerConfig(operatedEnv).instanceMode).toBe('operated');
    expect(() => loadWorkerConfig({ ...operatedEnv, INSTANCE_MODE: 'self-hosted' })).toThrow(
      /INSTANCE_MODE/,
    );
    // The worker keeps nothing of the key.
    expect(JSON.stringify(loadWorkerConfig(operatedEnv))).not.toContain(OPERATOR_KEY);
  });

  it('serves no health port unless PORT is set (#316)', () => {
    expect(loadWorkerConfig(validEnv).healthPort).toBeUndefined();
    expect(loadWorkerConfig({ ...validEnv, PORT: '8080' }).healthPort).toBe(8080);
    expect(() => loadWorkerConfig({ ...validEnv, PORT: '0' })).toThrow(InvalidConfigError);
  });
});

describe('loadInstanceId', () => {
  it('is optional and validated', () => {
    expect(loadInstanceId({})).toBeUndefined();
    expect(loadInstanceId({ INSTANCE_ID: 'ins_123' })).toBe('ins_123');
    expect(() => loadInstanceId({ INSTANCE_ID: '../ins' })).toThrow(/INSTANCE_ID/);
  });
});

describe('loadDatabaseConfig', () => {
  it('only requires the database variables', () => {
    expect(loadDatabaseConfig({ DATABASE_URL: validEnv.DATABASE_URL })).toEqual({
      url: validEnv.DATABASE_URL,
      poolMax: 10,
    });
  });
});
