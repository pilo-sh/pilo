export const TLS_MIN_VERSION = 'TLSv1.3';
// Short-lived certificates are rotated by replacing their files; they are re-read this often.
export const TLS_RELOAD_INTERVAL_MS = 30_000;
export const PEM_CERTIFICATE_MARKER = '-----BEGIN CERTIFICATE-----';
// Node prints a subject alternative name list as `TYPE:value, TYPE:value`, quoting a value as a
// JSON string when it contains a separator.
export const URI_SAN_PATTERN = /(?:^|, )URI:("(?:[^"\\]|\\.)*"|[^,]*)/g;
