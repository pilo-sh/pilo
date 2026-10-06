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

const loadWithShortSecret = () => loadApiConfig({ ...validEnv, ADMIN_SECRET: 'short-secret' });

describe('loadApiConfig', () => {
  it('applies defaults', () => {
    expect(loadApiConfig(validEnv)).toEqual({
      nodeEnv: 'development',
      instanceId: undefined,
      port: 3000,
      logLevel: 'log',
      database: { url: validEnv.DATABASE_URL, poolMax: 10 },
      jobs: { databaseUrl: validEnv.DATABASE_URL, poolMax: 2 },
      encryptionKey: Buffer.alloc(32, 7),
      billingAdapters: {},
      adminSecret: validEnv.ADMIN_SECRET,
      authSecret: validEnv.AUTH_SECRET,
      apiDocsEnabled: true,
    });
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

  it('accepts no admin secret: admin tokens only (ADR-013)', () => {
    const { ADMIN_SECRET: _admin, ...env } = validEnv;
    expect(loadApiConfig(env).adminSecret).toBeUndefined();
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
  it('reads a billing adapter only with both its endpoint and its secret', () => {
    const adapter = {
      BILLING_ADAPTER_STRIPE_URL: 'http://billing-stripe.internal:8080',
      BILLING_ADAPTER_STRIPE_SECRET: 's'.repeat(32),
    };
    expect(loadApiConfig({ ...validEnv, ...adapter }).billingAdapters).toEqual({
      stripe: { url: 'http://billing-stripe.internal:8080', secret: 's'.repeat(32) },
    });
    expect(() =>
      loadApiConfig({
        ...validEnv,
        BILLING_ADAPTER_STRIPE_URL: adapter.BILLING_ADAPTER_STRIPE_URL,
      }),
    ).toThrow(/BILLING_ADAPTER_STRIPE_SECRET/);
    expect(() =>
      loadApiConfig({ ...validEnv, ...adapter, BILLING_ADAPTER_STRIPE_SECRET: 'short' }),
    ).toThrow(InvalidConfigError);
  });

  it('does not require the admin secret', () => {
    const { ADMIN_SECRET: _admin, AUTH_SECRET: _auth, ...workerEnv } = validEnv;
    expect(loadWorkerConfig(workerEnv).jobs).toEqual({
      databaseUrl: validEnv.DATABASE_URL,
      poolMax: 2,
    });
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
