import { describe, expect, it } from 'vitest';
import { loadAdapterConfig } from './config.js';

const SECRET = 'adapter-secret-0123456789abcdef0123456789';
const sharedSecret = { SECURITY_MODE: 'shared-secret', BILLING_ADAPTER_SECRET: SECRET };
const mtls = {
  SECURITY_MODE: 'mtls',
  WORKLOAD_TLS_CERT_FILE: '/run/workload/tls.crt',
  WORKLOAD_TLS_KEY_FILE: '/run/workload/tls.key',
  WORKLOAD_TLS_TRUST_FILE: '/run/workload/trust.pem',
  PEER_IDENTITY: 'urn:example:platform',
};

describe('adapter configuration', () => {
  it('reads the shared-secret mode', () => {
    expect(loadAdapterConfig(sharedSecret)).toEqual({
      port: 8080,
      logLevel: 'info',
      security: { mode: 'shared-secret', secret: SECRET },
    });
  });

  it('reads the mtls mode', () => {
    expect(loadAdapterConfig({ ...mtls, PORT: '8443' })).toEqual({
      port: 8443,
      logLevel: 'info',
      security: {
        mode: 'mtls',
        files: {
          certFile: '/run/workload/tls.crt',
          keyFile: '/run/workload/tls.key',
          trustFile: '/run/workload/trust.pem',
        },
        peerIdentity: 'urn:example:platform',
      },
    });
  });

  it('never infers the mode', () => {
    const { SECURITY_MODE: _secret, ...implicitSecret } = sharedSecret;
    const { SECURITY_MODE: _mtls, ...implicitMtls } = mtls;
    expect(() => loadAdapterConfig(implicitSecret)).toThrow(/SECURITY_MODE/);
    expect(() => loadAdapterConfig(implicitMtls)).toThrow(/SECURITY_MODE/);
    expect(() => loadAdapterConfig({ ...sharedSecret, SECURITY_MODE: 'none' })).toThrow(
      /SECURITY_MODE/,
    );
  });

  it('refuses incomplete or mixed modes', () => {
    expect(() => loadAdapterConfig({ SECURITY_MODE: 'shared-secret' })).toThrow(
      /BILLING_ADAPTER_SECRET/,
    );
    for (const variable of Object.keys(mtls).filter((key) => key !== 'SECURITY_MODE')) {
      expect(() => loadAdapterConfig({ ...mtls, [variable]: undefined })).toThrow(variable);
      expect(() =>
        loadAdapterConfig({ ...sharedSecret, [variable]: mtls[variable as keyof typeof mtls] }),
      ).toThrow(variable);
    }
    // mtls never falls back to, nor accepts, the shared secret.
    expect(() => loadAdapterConfig({ ...mtls, BILLING_ADAPTER_SECRET: SECRET })).toThrow(
      /BILLING_ADAPTER_SECRET/,
    );
  });

  it('never prints a configured value', () => {
    expect(() => loadAdapterConfig({ ...mtls, BILLING_ADAPTER_SECRET: SECRET })).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining(SECRET) }),
    );
  });
});
