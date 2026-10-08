import type { X509Certificate } from 'node:crypto';
import { URI_SAN_PATTERN } from './workload-tls.constants.js';

// The URI subject alternative names of a certificate, from Node's `subjectAltName` string.
export function uriSubjectAltNames(subjectAltName: string | undefined): string[] {
  return [...(subjectAltName ?? '').matchAll(URI_SAN_PATTERN)].map(([, value = '']) =>
    value.startsWith('"') ? (JSON.parse(value) as string) : value,
  );
}

// Whether a peer certificate carries the expected workload identity, an opaque configured value
// compared exactly: no scheme or form is assumed, no DNS name is trusted.
//
// Provisional carrier (#99): until Control's workload-identity ADR decides where an identity is
// carried, it is read from the certificate's URI subject alternative names. This function is the
// only place that knows it; callers pass the whole certificate.
export function hasPeerIdentity(
  certificate: X509Certificate | undefined,
  expected: string,
): boolean {
  return uriSubjectAltNames(certificate?.subjectAltName).includes(expected);
}
