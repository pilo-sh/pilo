import { describe, expect, it } from 'vitest';
import { canonicalHost, isPrivateAddress, isPrivateHost } from './address.js';

describe('isPrivateAddress', () => {
  it.each([
    // Unspecified and "this network".
    '0.0.0.0',
    '0.1.2.3',
    // Loopback.
    '127.0.0.1',
    '127.255.255.254',
    // Private (RFC 1918).
    '10.0.0.1',
    '10.255.255.255',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.0.1',
    '192.168.255.255',
    // Carrier-grade NAT.
    '100.64.0.1',
    '100.127.255.255',
    // Link-local, with the cloud metadata address.
    '169.254.0.1',
    '169.254.169.254',
    // Protocol assignments, documentation, 6to4 relays, benchmarking.
    '192.0.0.1',
    '192.0.2.1',
    '198.51.100.1',
    '203.0.113.1',
    '192.88.99.1',
    '198.18.0.1',
    '198.19.255.255',
    // Multicast, reserved and broadcast.
    '224.0.0.1',
    '239.255.255.255',
    '240.0.0.1',
    '255.255.255.255',
    // IPv6: unspecified, loopback, unique local, link-local, site-local, multicast.
    '::',
    '::1',
    'fc00::1',
    'fd00::1',
    'fdff:ffff::1',
    'fe80::1',
    'fe80::1%eth0',
    'febf::1',
    'fec0::1',
    'ff02::1',
    // Documentation, Teredo, local NAT64.
    '2001:db8::1',
    '2001:0:4136:e378:8000:63bf:3fff:fdd2',
    '64:ff9b:1::1',
    // IPv4 inside IPv6: mapped, compatible, NAT64, 6to4.
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '::ffff:10.0.0.1',
    '::ffff:169.254.169.254',
    '::ffff:a9fe:a9fe',
    '::ffff:192.168.1.1',
    '::ffff:100.64.0.1',
    '::127.0.0.1',
    '::a00:1',
    '64:ff9b::a9fe:a9fe',
    '64:ff9b::10.0.0.1',
    '2002:7f00:1::',
    '2002:a00:1::1',
    '2002:c0a8:101::1',
    // Not an address at all.
    'not-an-address',
    '',
    '2130706433',
    '0x7f.1',
  ])('refuses %s', (address) => {
    expect(isPrivateAddress(address)).toBe(true);
  });

  it.each([
    '8.8.8.8',
    '1.1.1.1',
    '93.184.215.14',
    '172.15.255.255',
    '172.32.0.1',
    '100.63.255.255',
    '100.128.0.1',
    '169.253.255.255',
    '192.167.255.255',
    '198.17.255.255',
    '198.20.0.1',
    '223.255.255.255',
    '2606:4700:4700::1111',
    '2a00:1450:4007:80e::200e',
    '::ffff:8.8.8.8',
    '64:ff9b::808:808',
    '2002:808:808::1',
  ])('accepts %s', (address) => {
    expect(isPrivateAddress(address)).toBe(false);
  });
});

describe('canonicalHost', () => {
  it.each([
    ['Example.COM', 'example.com'],
    ['example.com.', 'example.com'],
    ['2130706433', '127.0.0.1'],
    ['0x7f000001', '127.0.0.1'],
    ['0x7f.1', '127.0.0.1'],
    ['0177.0.0.1', '127.0.0.1'],
    ['127.1', '127.0.0.1'],
    ['127.0.0.1.', '127.0.0.1'],
    ['127.0.0.%31', '127.0.0.1'],
    ['[::1]', '::1'],
    ['::1', '::1'],
    ['[::FFFF:7F00:1]', '::ffff:7f00:1'],
  ])('reads %s as %s', (raw, host) => {
    expect(canonicalHost(raw)).toBe(host);
  });

  it.each([
    '',
    'user@example.com',
    'user:pass@example.com',
    'example.com:25',
    'example.com:80',
    'example.com/path',
    'example.com?x',
    'example.com#x',
    'exa mple.com',
    'example.com\\@127.0.0.1',
    '[::1',
  ])('refuses %s, which is not a host alone', (raw) => {
    expect(canonicalHost(raw)).toBeNull();
  });
});

describe('isPrivateHost', () => {
  it.each([
    'localhost',
    'LOCALHOST',
    'localhost.',
    'app.localhost',
    'printer.local',
    'metadata.internal',
    'metadata.google.internal',
    'intranet',
    'postgres',
    '127.0.0.1',
    '2130706433',
    '0x7f.1',
    '0177.0.0.1',
    '127.1',
    '169.254.169.254',
    '0xa9fea9fe',
    '[::1]',
    '::1',
    '[::ffff:10.0.0.1]',
    '[fd00::1]',
    'user@example.com',
    'example.com:5432',
    '',
  ])('refuses %s', (host) => {
    expect(isPrivateHost(host)).toBe(true);
  });

  it.each(['example.com', 'smtp.example.com.', '8.8.8.8', '[2606:4700:4700::1111]'])(
    'says nothing against %s',
    (host) => {
      expect(isPrivateHost(host)).toBe(false);
    },
  );
});
