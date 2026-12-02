import { describe, expect, it } from 'vitest';
import { assertEndpointUrl, isPrivateAddress } from './endpoint-url.js';
import { WebhooksInvalidError, WebhookUrlRefusedError } from './errors.js';
import { generateSigningSecret } from './signing-secret.js';
import { WebhookEndpoint } from './webhook-endpoint.js';

const now = new Date('2026-12-02T10:00:00Z');

function create(eventTypes: string[]) {
  return WebhookEndpoint.create({
    id: 'whe_1',
    url: 'https://api.example.com/events',
    description: '  Billing sync  ',
    eventTypes,
    encryptedSecret: 'enc',
    now,
  });
}

describe('isPrivateAddress', () => {
  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.20.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '224.0.0.1',
    '::1',
    '::',
    'fd00::1',
    'fe80::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '64:ff9b::a9fe:a9fe',
    'not-an-address',
  ])('refuses %s', (address) => {
    expect(isPrivateAddress(address)).toBe(true);
  });

  it.each(['8.8.8.8', '1.1.1.1', '172.32.0.1', '2606:4700:4700::1111', '::ffff:8.8.8.8'])(
    'accepts %s',
    (address) => {
      expect(isPrivateAddress(address)).toBe(false);
    },
  );
});

describe('assertEndpointUrl', () => {
  it('accepts a public HTTPS URL', () => {
    expect(assertEndpointUrl('https://api.example.com/events?x=1', false)).toBe(
      'https://api.example.com/events?x=1',
    );
  });

  it.each([
    ['http://api.example.com/events', 'HTTPS'],
    ['https://user:pass@api.example.com/', 'credentials'],
    ['https://localhost:3000/', 'private'],
    ['https://app.localhost/', 'private'],
    ['https://metadata.internal/', 'private'],
    ['https://intranet/', 'private'],
    ['https://127.0.0.1/', 'private'],
    ['https://2130706433/', 'private'],
    ['https://0x7f.1/', 'private'],
    ['https://[::1]/', 'private'],
    ['https://169.254.169.254/latest/meta-data', 'private'],
  ])('refuses %s', (url, reason) => {
    expect(() => assertEndpointUrl(url, false)).toThrow(WebhookUrlRefusedError);
    expect(() => assertEndpointUrl(url, false)).toThrow(new RegExp(reason));
  });

  it('refuses what is not an absolute URL', () => {
    expect(() => assertEndpointUrl('/events', false)).toThrow(WebhooksInvalidError);
  });

  it('lets a local instance use private addresses and plain HTTP', () => {
    expect(assertEndpointUrl('http://localhost:4000/events', true)).toBe(
      'http://localhost:4000/events',
    );
    expect(() => assertEndpointUrl('ftp://localhost/', true)).toThrow(WebhookUrlRefusedError);
  });
});

describe('WebhookEndpoint', () => {
  it('keeps known event types once, in the catalog order', () => {
    const endpoint = create(['subscription.ended', 'subscription.started', 'subscription.ended']);
    expect(endpoint.toState()).toMatchObject({
      description: 'Billing sync',
      eventTypes: ['subscription.started', 'subscription.ended'],
      enabled: true,
      disabledReason: null,
    });
    expect(() => create([])).toThrow(WebhooksInvalidError);
    expect(() => create(['subscription.*'])).toThrow(/Unknown event types: subscription\.\*/);
    expect(() => create(['subscription.*'])).toThrow(
      expect.objectContaining({ field: 'eventTypes' }),
    );
  });

  it('turns off by hand, and back on with its failures cleared', () => {
    const endpoint = WebhookEndpoint.restore({
      ...create(['purchase.completed']).toState(),
      enabled: false,
      disabledReason: 'FAILING',
      failingSince: now,
    });
    endpoint.change({ enabled: true }, now);
    expect(endpoint.toState()).toMatchObject({
      enabled: true,
      disabledReason: null,
      failingSince: null,
    });
    endpoint.change({ enabled: false, description: null }, now);
    expect(endpoint.toState()).toMatchObject({
      enabled: false,
      disabledReason: 'MANUAL',
      description: null,
    });
  });
});

describe('generateSigningSecret', () => {
  it('makes a Standard Webhooks secret of 32 random bytes', () => {
    const secret = generateSigningSecret();
    expect(secret).toMatch(/^whsec_[A-Za-z0-9+/]{43}=$/);
    expect(generateSigningSecret()).not.toBe(secret);
  });
});
