import { AsyncLocalStorage } from 'node:async_hooks';
import type { Fetch } from './outbound.types.js';

// Nest token of the instance's outbound gate (OutboundModule).
export const OUTBOUND_GATE = Symbol('OUTBOUND_GATE');

// Host names that always mean the instance's own network.
export const PRIVATE_HOST_NAMES: readonly string[] = ['localhost'];
export const PRIVATE_HOST_SUFFIXES: readonly string[] = ['.localhost', '.local', '.internal'];

// IPv4 ranges a destination set by an application may never be in (SSRF, ADR-018 § 4), as
// [first address, prefix length]: unspecified, private, carrier-grade NAT, loopback, link-local
// (cloud metadata), IETF protocol assignments, documentation, 6to4 relays, benchmarking,
// multicast and reserved (broadcast included).
export const PRIVATE_IPV4_RANGES: readonly (readonly [string, number])[] = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
];

export const IPV4_BITS = 32;
export const IPV6_GROUPS = 8;
export const HEX_RADIX = 16;

// Marks the error of a refused destination, to tell it from a network error. The same code is on
// the lookup error a socket gets and on OutboundAddressRefusedError.
export const OUTBOUND_ADDRESS_REFUSED_CODE = 'OUTBOUND_ADDRESS_REFUSED';
export const OUTBOUND_TIMEOUT_CODE = 'OUTBOUND_TIMEOUT';

// The guarded fetch: one answer, no redirect followed, a bounded wait and a bounded body.
export const GUARDED_FETCH_TIMEOUT_MS = 10_000;
export const GUARDED_FETCH_MAX_BYTES = 1024 * 1024;
export const GUARDED_FETCH_PROTOCOLS: readonly string[] = ['http:', 'https:'];
// Statuses whose answer has no body (Fetch standard): a Response refuses one with them.
export const NULL_BODY_STATUSES: readonly number[] = [204, 205, 304];
export const HTTP_STATUS_MIN = 200;
export const HTTP_REDIRECT_MIN = 300;
export const HTTP_REDIRECT_MAX = 399;

// The fetch of the code currently running inside `OutboundGate.run`, if any (scoped-fetch.ts).
export const FETCH_SCOPE = new AsyncLocalStorage<Fetch>();
