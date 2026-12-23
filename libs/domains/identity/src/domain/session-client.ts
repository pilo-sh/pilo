import { isIPv4, isIPv6 } from 'node:net';
import {
  IPV4_SHOWN_OCTETS,
  IPV6_SHOWN_GROUPS,
  SESSION_BROWSERS,
  SESSION_SYSTEMS,
} from './identity.constants.js';
import type { SessionDevice } from './identity.types.js';

function firstMatch(
  userAgent: string,
  patterns: readonly (readonly [RegExp, string])[],
): string | null {
  return patterns.find(([pattern]) => pattern.test(userAgent))?.[1] ?? null;
}

// The browser and the system a user agent names (ADR-028 § 4): enough for a person to recognise
// their devices, nothing more precise (no version).
export function sessionDevice(userAgent: string | null): SessionDevice {
  if (!userAgent) {
    return { browser: null, os: null };
  }
  return {
    browser: firstMatch(userAgent, SESSION_BROWSERS),
    os: firstMatch(userAgent, SESSION_SYSTEMS),
  };
}

// The network of an address, never the address: its /24 (IPv4) or /48 (IPv6).
export function approximateAddress(address: string | null): string | null {
  // An IPv4 address written as IPv6 (::ffff:a.b.c.d) is shown as IPv4.
  const mapped = address?.toLowerCase().startsWith('::ffff:') ? address.slice(7) : null;
  if (mapped && isIPv4(mapped)) {
    return approximateAddress(mapped);
  }
  if (address && isIPv4(address)) {
    return `${address.split('.').slice(0, IPV4_SHOWN_OCTETS).join('.')}.0/24`;
  }
  if (address && isIPv6(address)) {
    const [head = '', tail = ''] = address.split('::');
    const groups = head.split(':').filter(Boolean);
    const missing = 8 - groups.length - tail.split(':').filter(Boolean).length;
    const full = [
      ...groups,
      ...Array.from({ length: missing }, () => '0'),
      ...tail.split(':').filter(Boolean),
    ];
    return `${full.slice(0, IPV6_SHOWN_GROUPS).join(':')}::/48`;
  }
  return null;
}
