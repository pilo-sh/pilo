import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { X509Certificate } from 'node:crypto';
import { createTestPki } from '@pilo-platform/testing';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { hasPeerIdentity, uriSubjectAltNames } from './peer-identity.js';
import { ReloadingTlsMaterial, readTlsMaterial } from './tls-material.js';

const pki = createTestPki();
pki.ca('root');
afterAll(() => pki.remove());

const certificate = (certFile: string) => new X509Certificate(readFileSync(certFile));

describe('peer identity', () => {
  it('reads URI subject alternative peer only, quoted or not', () => {
    expect(
      uriSubjectAltNames('DNS:localhost, URI:spiffe://ins_1/billing-stripe, IP Address:127.0.0.1'),
    ).toEqual(['spiffe://ins_1/billing-stripe']);
    expect(uriSubjectAltNames('URI:"urn:a,b", URI:urn:c')).toEqual(['urn:a,b', 'urn:c']);
    expect(uriSubjectAltNames(undefined)).toEqual([]);
  });

  it('matches the configured identity exactly, whatever its form', () => {
    const files = pki.leaf('root', 'adapter', 'urn:example:billing-stripe');
    const peer = certificate(files.certFile);
    expect(hasPeerIdentity(peer, 'urn:example:billing-stripe')).toBe(true);
    for (const other of [
      'urn:example:billing',
      'urn:example:billing-stripe/',
      'URN:EXAMPLE:BILLING-STRIPE',
      'localhost',
      '127.0.0.1',
    ]) {
      expect(hasPeerIdentity(peer, other)).toBe(false);
    }
    expect(hasPeerIdentity(undefined, 'urn:example:billing-stripe')).toBe(false);
    expect(
      hasPeerIdentity(certificate(pki.leaf('root', 'anonymous', null).certFile), 'localhost'),
    ).toBe(false);
  });
});

describe('TLS material', () => {
  it('reads a certificate, its key and a trust bundle', () => {
    const files = pki.leaf('root', 'reader', 'urn:reader');
    expect(readTlsMaterial(files)).toEqual({
      cert: readFileSync(files.certFile, 'utf8'),
      key: readFileSync(files.keyFile, 'utf8'),
      ca: readFileSync(files.trustFile, 'utf8'),
    });
  });

  it('refuses missing, mismatched or empty material', () => {
    const files = pki.leaf('root', 'refused', 'urn:refused');
    const stranger = pki.leaf('root', 'stranger', 'urn:stranger');
    expect(() => readTlsMaterial({ ...files, certFile: `${pki.directory}/absent.pem` })).toThrow();
    expect(() => readTlsMaterial({ ...files, keyFile: stranger.keyFile })).toThrow();
    const empty = `${pki.directory}/empty.pem`;
    writeFileSync(empty, '');
    expect(() => readTlsMaterial({ ...files, trustFile: empty })).toThrow(/no certificate/);
    expect(() => readTlsMaterial({ ...files, certFile: empty })).toThrow();
  });

  it('takes rotated files into use, and keeps the previous material when they are invalid', () => {
    const first = pki.leaf('root', 'rotating', 'urn:rotating');
    const onError = vi.fn();
    const material = new ReloadingTlsMaterial(first, { onError });
    const changes = vi.fn();
    material.onChange(changes);
    const before = material.current;

    expect(material.reload()).toBe(false);
    pki.leaf('root', 'rotating', 'urn:rotating');
    expect(material.reload()).toBe(true);
    expect(material.current.cert).not.toBe(before.cert);
    expect(changes).toHaveBeenCalledWith(material.current);

    // Mid-replacement: a new certificate next to the old key.
    const rotated = material.current;
    const next = pki.leaf('root', 'next', 'urn:rotating');
    copyFileSync(next.certFile, first.certFile);
    expect(material.reload()).toBe(false);
    expect(material.current).toBe(rotated);
    expect(onError).toHaveBeenCalledOnce();
    material.close();
  });

  it('never starts without usable material', () => {
    const files = pki.leaf('root', 'start', 'urn:start');
    expect(
      () => new ReloadingTlsMaterial({ ...files, keyFile: `${pki.directory}/absent.key` }),
    ).toThrow();
  });
});
