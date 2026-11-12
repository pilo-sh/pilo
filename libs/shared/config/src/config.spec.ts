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
      consoleHost: undefined,
    });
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

const refusal = (env: Record<string, string | undefined>) => () =>
  loadWorkerConfig({ ...validEnv, ...env });

describe('loadWorkerConfig', () => {
  const workload = {
    WORKLOAD_TLS_CERT_FILE: '/run/workload/tls.crt',
    WORKLOAD_TLS_KEY_FILE: '/run/workload/tls.key',
    WORKLOAD_TLS_TRUST_FILE: '/run/workload/trust.pem',
  };
  const sharedSecret = {
    BILLING_ADAPTER_STRIPE_URL: 'http://billing-stripe.internal:8080',
    BILLING_ADAPTER_STRIPE_SECURITY_MODE: 'shared-secret',
    BILLING_ADAPTER_STRIPE_SECRET: 's'.repeat(32),
  };
  const mtls = {
    ...workload,
    BILLING_ADAPTER_STRIPE_URL: 'https://billing-stripe.internal:8443',
    BILLING_ADAPTER_STRIPE_SECURITY_MODE: 'mtls',
    BILLING_ADAPTER_STRIPE_PEER_IDENTITY: 'urn:example:billing-stripe',
  };

  it('reads an adapter in shared-secret mode', () => {
    expect(loadWorkerConfig({ ...validEnv, ...sharedSecret })).toMatchObject({
      billingAdapters: {
        stripe: {
          url: sharedSecret.BILLING_ADAPTER_STRIPE_URL,
          security: { mode: 'shared-secret', secret: 's'.repeat(32) },
        },
      },
      workloadTls: undefined,
    });
  });

  it('reads an adapter in mtls mode, with the workload TLS files', () => {
    expect(loadWorkerConfig({ ...validEnv, ...mtls })).toMatchObject({
      billingAdapters: {
        stripe: {
          url: mtls.BILLING_ADAPTER_STRIPE_URL,
          security: { mode: 'mtls', peerIdentity: 'urn:example:billing-stripe' },
        },
      },
      workloadTls: {
        certFile: '/run/workload/tls.crt',
        keyFile: '/run/workload/tls.key',
        trustFile: '/run/workload/trust.pem',
      },
    });
  });

  it('never infers the security mode', () => {
    const { BILLING_ADAPTER_STRIPE_SECURITY_MODE: _secret, ...implicitSecret } = sharedSecret;
    const { BILLING_ADAPTER_STRIPE_SECURITY_MODE: _mtls, ...implicitMtls } = mtls;
    expect(refusal(implicitSecret)).toThrow(/BILLING_ADAPTER_STRIPE_SECURITY_MODE/);
    expect(refusal(implicitMtls)).toThrow(/BILLING_ADAPTER_STRIPE_SECURITY_MODE/);
    expect(refusal({ ...sharedSecret, BILLING_ADAPTER_STRIPE_SECURITY_MODE: 'tls' })).toThrow(
      /BILLING_ADAPTER_STRIPE_SECURITY_MODE/,
    );
  });

  it('refuses an incomplete shared-secret adapter, or one mixed with mtls', () => {
    expect(refusal({ ...sharedSecret, BILLING_ADAPTER_STRIPE_SECRET: undefined })).toThrow(
      /BILLING_ADAPTER_STRIPE_SECRET: required in shared-secret mode/,
    );
    expect(refusal({ ...sharedSecret, BILLING_ADAPTER_STRIPE_SECRET: 'short' })).toThrow(
      InvalidConfigError,
    );
    expect(refusal({ ...sharedSecret, BILLING_ADAPTER_STRIPE_PEER_IDENTITY: 'urn:x' })).toThrow(
      /BILLING_ADAPTER_STRIPE_PEER_IDENTITY: only used in mtls mode/,
    );
  });

  it('refuses an incomplete mtls adapter, never falling back to the shared secret', () => {
    expect(refusal({ ...mtls, BILLING_ADAPTER_STRIPE_PEER_IDENTITY: undefined })).toThrow(
      /BILLING_ADAPTER_STRIPE_PEER_IDENTITY: required in mtls mode/,
    );
    expect(refusal({ ...mtls, BILLING_ADAPTER_STRIPE_SECRET: 's'.repeat(32) })).toThrow(
      /BILLING_ADAPTER_STRIPE_SECRET: not used in mtls mode/,
    );
    expect(
      refusal({ ...mtls, BILLING_ADAPTER_STRIPE_URL: 'http://billing-stripe.internal:8443' }),
    ).toThrow(/BILLING_ADAPTER_STRIPE_URL: must be https in mtls mode/);
    expect(
      refusal({
        ...mtls,
        WORKLOAD_TLS_CERT_FILE: undefined,
        WORKLOAD_TLS_KEY_FILE: undefined,
        WORKLOAD_TLS_TRUST_FILE: undefined,
      }),
    ).toThrow(/WORKLOAD_TLS_CERT_FILE: required by an adapter in mtls mode/);
    expect(refusal({ ...mtls, WORKLOAD_TLS_TRUST_FILE: undefined })).toThrow(
      /WORKLOAD_TLS_TRUST_FILE: the workload TLS files are set together/,
    );
  });

  it('refuses the workload TLS files outside mtls mode', () => {
    for (const variable of Object.keys(workload)) {
      const file = workload[variable as keyof typeof workload];
      expect(refusal({ ...sharedSecret, [variable]: file })).toThrow(
        `${variable}: only used by an adapter in mtls mode`,
      );
      expect(refusal({ [variable]: file })).toThrow(
        `${variable}: only used by an adapter in mtls mode`,
      );
    }
    expect(refusal({ ...sharedSecret, ...workload })).toThrow(InvalidConfigError);
  });

  it('refuses adapter settings without an adapter URL', () => {
    expect(refusal({ BILLING_ADAPTER_STRIPE_SECURITY_MODE: 'mtls' })).toThrow(
      /BILLING_ADAPTER_STRIPE_SECURITY_MODE: requires BILLING_ADAPTER_STRIPE_URL/,
    );
    expect(refusal({ BILLING_ADAPTER_STRIPE_SECRET: 's'.repeat(32) })).toThrow(
      /BILLING_ADAPTER_STRIPE_SECRET: requires BILLING_ADAPTER_STRIPE_URL/,
    );
  });

  it('never prints a configured value in an error', () => {
    expect(refusal({ ...mtls, BILLING_ADAPTER_STRIPE_SECRET: 'v'.repeat(40) })).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining('v'.repeat(40)) }),
    );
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
