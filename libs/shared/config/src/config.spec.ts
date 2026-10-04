import { describe, expect, it } from 'vitest';
import { loadApiConfig, loadDatabaseConfig } from './config.js';
import { InvalidConfigError } from './config.errors.js';

const validEnv = {
  DATABASE_URL: 'postgres://user:pass@localhost:5432/db',
  BFF_SERVICE_TOKEN: 'x'.repeat(32),
};

const loadWithShortToken = () => loadApiConfig({ ...validEnv, BFF_SERVICE_TOKEN: 'short-secret' });

describe('loadApiConfig', () => {
  it('applies defaults', () => {
    expect(loadApiConfig(validEnv)).toEqual({
      nodeEnv: 'development',
      port: 3000,
      logLevel: 'log',
      database: { url: validEnv.DATABASE_URL, poolMax: 10 },
      bffServiceToken: validEnv.BFF_SERVICE_TOKEN,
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

  it('rejects a short service token without echoing its value', () => {
    expect(loadWithShortToken).toThrow(InvalidConfigError);
    expect(loadWithShortToken).toThrow(/BFF_SERVICE_TOKEN/);
    expect(loadWithShortToken).not.toThrow(/short-secret/);
  });

  it('rejects a non PostgreSQL database URL', () => {
    expect(() => loadApiConfig({ ...validEnv, DATABASE_URL: 'mysql://localhost/db' })).toThrow(
      /DATABASE_URL/,
    );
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
