import { isIP, isIPv4, isIPv6 } from 'node:net';
import {
  HEX_RADIX,
  IPV4_BITS,
  IPV6_GROUPS,
  PRIVATE_HOST_NAMES,
  PRIVATE_HOST_SUFFIXES,
  PRIVATE_IPV4_RANGES,
} from './outbound.constants.js';

// Whether an IP address belongs to the instance's own network or a special range: asked for
// every address a socket is about to connect to, and for literal hosts when a setting is saved.
// Anything that is not an IP address is refused.
export function isPrivateAddress(address: string): boolean {
  if (isIPv4(address)) {
    return isPrivateIpv4(address);
  }
  if (isIPv6(address)) {
    return isPrivateIpv6(address);
  }
  return true;
}

// A host as the URL parser reads it: lower case, an IPv4 address in its dotted form whatever its
// spelling (`2130706433`, `0x7f.1`, `0177.0.0.1`), an IPv6 address without brackets, no trailing
// dot. Null when it is not a host alone (credentials, a port, a path, a space…).
export function canonicalHost(raw: string): string | null {
  const bare = raw.replace(/^\[(.*)\]$/, '$1');
  if (!isIPv6(bare) && raw.includes(':')) {
    return null;
  }
  const authority = isIPv6(bare) ? `[${bare}]` : raw;
  let url: URL;
  try {
    url = new URL(`http://${authority}/`);
  } catch {
    return null;
  }
  const alone =
    url.username === '' &&
    url.password === '' &&
    url.port === '' &&
    url.pathname === '/' &&
    url.search === '' &&
    url.hash === '' &&
    !/[\s/\\?#@]/.test(raw);
  if (!alone || url.hostname === '') {
    return null;
  }
  return url.hostname.replace(/^\[(.*)\]$/, '$1').replace(/\.$/, '');
}

// Whether a host, as written, can only mean the instance's own network: a private address in any
// spelling, `localhost`, a name of a private zone, a single-label name, or no host at all. A
// public-looking name says nothing yet: it is resolved, and checked, when the connection is made.
export function isPrivateHost(raw: string): boolean {
  const host = canonicalHost(raw);
  if (host === null) {
    return true;
  }
  if (isIP(host) !== 0) {
    return isPrivateAddress(host);
  }
  return (
    PRIVATE_HOST_NAMES.includes(host) ||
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

function embeddedIpv4(high: number, low: number): string {
  return `${high >>> 8}.${high & 0xff}.${low >>> 8}.${low & 0xff}`;
}

function isPrivateIpv6(address: string): boolean {
  const groups = ipv6Groups(address);
  const [first = 0, second = 0] = groups;
  const allZeroUntil = (index: number) => groups.slice(0, index).every((group) => group === 0);
  // Unspecified and loopback.
  if (allZeroUntil(7) && (groups[7] === 0 || groups[7] === 1)) {
    return true;
  }
  // IPv4-mapped (::ffff:a.b.c.d), IPv4-compatible (::a.b.c.d) and NAT64 (64:ff9b::a.b.c.d):
  // judged by the IPv4 inside.
  const mapped = allZeroUntil(5) && groups[5] === 0xffff;
  const compatible = allZeroUntil(6);
  const nat64 = first === 0x64 && second === 0xff9b && groups.slice(2, 6).every((g) => g === 0);
  if (mapped || compatible || nat64) {
    return isPrivateIpv4(embeddedIpv4(groups[6] ?? 0, groups[7] ?? 0));
  }
  // 6to4 (2002:a.b.c.d::/48): judged by the IPv4 it carries.
  if (first === 0x2002) {
    return isPrivateIpv4(embeddedIpv4(second, groups[2] ?? 0));
  }
  // Local NAT64 (64:ff9b:1::/48), Teredo (2001::/32), documentation (2001:db8::/32), unique
  // local (fc00::/7), link-local (fe80::/10), site-local (fec0::/10) and multicast (ff00::/8).
  return (
    (first === 0x64 && second === 0xff9b) ||
    (first === 0x2001 && second === 0) ||
    (first === 0x2001 && second === 0x0db8) ||
    (first & 0xfe00) === 0xfc00 ||
    (first & 0xffc0) === 0xfe80 ||
    (first & 0xffc0) === 0xfec0 ||
    (first & 0xff00) === 0xff00
  );
}
