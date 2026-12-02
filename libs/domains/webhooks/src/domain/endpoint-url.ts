import { isIPv4, isIPv6 } from 'node:net';
import { WebhooksInvalidError, WebhookUrlRefusedError } from './errors.js';
import {
  HEX_RADIX,
  IPV4_BITS,
  IPV6_GROUPS,
  PRIVATE_HOST_NAMES,
  PRIVATE_HOST_SUFFIXES,
  PRIVATE_IPV4_RANGES,
  WEBHOOK_URL_MAX_LENGTH,
} from './webhooks.constants.js';

// Whether an IP address belongs to the instance's own network or a special range (ADR-018 § 4):
// the delivery worker asks it for every resolved address, registration for literal hosts.
export function isPrivateAddress(address: string): boolean {
  if (isIPv4(address)) {
    return isPrivateIpv4(address);
  }
  if (isIPv6(address)) {
    return isPrivateIpv6(address);
  }
  return true;
}

// Checks an endpoint URL before it is saved: HTTPS, no credentials, and never a private host
// unless the instance allows private addresses (then plain HTTP is allowed too, for localhost).
// Names are resolved again at each delivery.
export function assertEndpointUrl(raw: string, allowPrivateAddresses: boolean): string {
  if (raw.length > WEBHOOK_URL_MAX_LENGTH) {
    throw new WebhooksInvalidError(
      `url must contain at most ${WEBHOOK_URL_MAX_LENGTH} characters`,
      'url',
    );
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new WebhooksInvalidError('url must be an absolute URL', 'url');
  }
  if (url.username !== '' || url.password !== '') {
    throw new WebhookUrlRefusedError('credentials in the URL');
  }
  const isHttps = url.protocol === 'https:';
  if (!isHttps && !(allowPrivateAddresses && url.protocol === 'http:')) {
    throw new WebhookUrlRefusedError('it must use HTTPS');
  }
  if (!allowPrivateAddresses && isPrivateHost(url.hostname)) {
    throw new WebhookUrlRefusedError('a private, loopback or link-local address');
  }
  return url.toString();
}

function isPrivateHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (isIPv4(host) || isIPv6(host)) {
    return isPrivateAddress(host);
  }
  return (
    (PRIVATE_HOST_NAMES as readonly string[]).includes(host) ||
    PRIVATE_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix)) ||
    !host.includes('.')
  );
}

function ipv4ToNumber(address: string): number {
  return address.split('.').reduce((value, octet) => value * 256 + Number(octet), 0);
}

function isPrivateIpv4(address: string): boolean {
  const value = ipv4ToNumber(address);
  return PRIVATE_IPV4_RANGES.some(([base, prefix]) => {
    const size = 2 ** (IPV4_BITS - prefix);
    const start = ipv4ToNumber(base);
    return value >= start && value < start + size;
  });
}

// The eight 16-bit groups of an IPv6 address; an embedded dotted IPv4 becomes its last two.
function ipv6Groups(address: string): number[] {
  let text = address.toLowerCase().split('%')[0] ?? '';
  const dotted = /(\d+\.\d+\.\d+\.\d+)$/.exec(text);
  if (dotted?.[1]) {
    const value = ipv4ToNumber(dotted[1]);
    text =
      text.slice(0, -dotted[1].length) +
      `${(value >>> 16).toString(HEX_RADIX)}:${(value & 0xffff).toString(HEX_RADIX)}`;
  }
  const [head = '', tail] = text.split('::');
  const left = head === '' ? [] : head.split(':');
  const right = tail === undefined || tail === '' ? [] : tail.split(':');
  const missing = IPV6_GROUPS - left.length - right.length;
  return [
    ...left,
    ...Array.from({ length: tail === undefined ? 0 : missing }, () => '0'),
    ...right,
  ].map((group) => Number.parseInt(group, HEX_RADIX));
}

function isPrivateIpv6(address: string): boolean {
  const groups = ipv6Groups(address);
  const [first = 0] = groups;
  const allZeroUntil = (index: number) => groups.slice(0, index).every((group) => group === 0);
  // Unspecified and loopback.
  if (allZeroUntil(7) && (groups[7] === 0 || groups[7] === 1)) {
    return true;
  }
  // IPv4-mapped (::ffff:a.b.c.d) and NAT64 (64:ff9b::a.b.c.d): judged by the IPv4 inside.
  const mapped = allZeroUntil(5) && groups[5] === 0xffff;
  const nat64 = first === 0x64 && groups[1] === 0xff9b && groups.slice(2, 6).every((g) => g === 0);
  if (mapped || nat64) {
    const high = groups[6] ?? 0;
    const low = groups[7] ?? 0;
    return isPrivateIpv4(`${high >>> 8}.${high & 0xff}.${low >>> 8}.${low & 0xff}`);
  }
  // Unique local (fc00::/7), link-local (fe80::/10), multicast (ff00::/8), documentation.
  return (
    (first & 0xfe00) === 0xfc00 ||
    (first & 0xffc0) === 0xfe80 ||
    (first & 0xff00) === 0xff00 ||
    (first === 0x2001 && groups[1] === 0x0db8)
  );
}
