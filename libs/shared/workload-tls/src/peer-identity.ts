import { URI_SAN_PATTERN } from './workload-tls.constants.js';

// The URI subject alternative names of a certificate, from Node's `subjectaltname` string.
export function uriSubjectAltNames(subjectAltName: string | undefined): string[] {
  return [...(subjectAltName ?? '').matchAll(URI_SAN_PATTERN)].map(([, value = '']) =>
    value.startsWith('"') ? (JSON.parse(value) as string) : value,
  );
}

// A workload identity is an opaque value, compared exactly with the certificate's URI subject
// alternative names: no scheme or form is assumed, no DNS name is trusted.
export function hasPeerIdentity(subjectAltName: string | undefined, expected: string): boolean {
  return uriSubjectAltNames(subjectAltName).includes(expected);
}
