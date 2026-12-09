import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { OutboundGate, outboundPolicyFor } from './outbound-gate.js';
import { OUTBOUND_ADDRESS_REFUSED_CODE } from './outbound.constants.js';
import { OutboundAddressRefusedError } from './outbound.errors.js';
import type { Resolver } from './outbound.types.js';

// The only server these tests reach: one of their own, on the loopback address. No DNS: every
// name is answered by an injected resolver.
const received: string[] = [];
let server: Server;
let port: number;

beforeAll(async () => {
  server = createServer((request, response) => {
    received.push(`${request.method} ${request.url}`);
    if (request.url === '/moved') {
      response.writeHead(302, { location: 'http://169.254.169.254/latest/meta-data' }).end();
      return;
    }
    if (request.url === '/large') {
      response.writeHead(200).end('x'.repeat(4096));
      return;
    }
    let body = '';
    request.on('data', (chunk: Buffer) => {
      body += chunk.toString();
    });
    request.on('end', () => {
      response
        .writeHead(200, { 'content-type': 'application/json' })
        .end(JSON.stringify({ echoed: body, type: request.headers['content-type'] ?? null }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as AddressInfo).port;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => {
  received.length = 0;
});

const resolveTo =
  (...addresses: string[]): Resolver =>
  async () =>
    addresses.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
const unresolved: Resolver = async () => {
  throw Object.assign(new Error('not found'), { code: 'ENOTFOUND' });
};

// A self-hosted instance where every name is this test's own server.
const loopbackGate = () => new OutboundGate('operator-choice', resolveTo('127.0.0.1'));

// What a socket gets from the gate's lookup.
const lookup = (gate: OutboundGate, all: boolean) =>
  new Promise((resolve) => {
    gate.lookup()('api.example.com', { all }, (error, address, family) =>
      resolve(error ? { code: error.code } : { address, family }),
    );
  });

describe('outboundPolicyFor', () => {
  it('lets only an operated instance be public-only', () => {
    expect(outboundPolicyFor('operated')).toBe('public-only');
    expect(outboundPolicyFor('self-hosted')).toBe('operator-choice');
  });
});

describe('OutboundGate.allowsPrivate', () => {
  it('never allows private addresses on an operated instance', () => {
    const gate = new OutboundGate('public-only');
    expect(gate.allowsPrivate()).toBe(false);
    expect(gate.allowsPrivate(true)).toBe(false);
  });

  it('follows the operator of a self-hosted instance', () => {
    const gate = new OutboundGate('operator-choice');
    expect(gate.allowsPrivate()).toBe(true);
    expect(gate.allowsPrivate(false)).toBe(false);
  });
});

describe('OutboundGate.assertHost (saving a setting)', () => {
  it.each(['localhost', '127.0.0.1', '2130706433', '0x7f.1', '[::1]', 'db.internal', 'redis'])(
    'refuses %s as written, without resolving it',
    async (host) => {
      const resolver = vi.fn(resolveTo('93.184.215.14'));
      await expect(new OutboundGate('public-only', resolver).assertHost(host)).rejects.toThrow(
        OutboundAddressRefusedError,
      );
      expect(resolver).not.toHaveBeenCalled();
    },
  );

  it('refuses a name resolving to a private address, even among public ones', async () => {
    const gate = new OutboundGate('public-only', resolveTo('93.184.215.14', '10.0.0.5'));
    const error = await gate.assertHost('smtp.example.com').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(OutboundAddressRefusedError);
    // Nothing of the resolution is told.
    expect((error as Error).message).not.toMatch(/10\.0\.0\.5|smtp\.example\.com/);
  });

  it('accepts a public name, a public address and a name that does not resolve yet', async () => {
    const gate = new OutboundGate('public-only', resolveTo('93.184.215.14'));
    await expect(gate.assertHost('smtp.example.com')).resolves.toBeUndefined();
    await expect(gate.assertHost('8.8.8.8')).resolves.toBeUndefined();
    await expect(
      new OutboundGate('public-only', unresolved).assertHost('later.example.com'),
    ).resolves.toBeUndefined();
  });

  it('checks nothing where the operator allows private addresses', async () => {
    const resolver = vi.fn(resolveTo('10.0.0.5'));
    const gate = new OutboundGate('operator-choice', resolver);
    await expect(gate.assertHost('localhost')).resolves.toBeUndefined();
    await expect(gate.assertHost('mailpit')).resolves.toBeUndefined();
    expect(resolver).not.toHaveBeenCalled();
    // Unless that operator did not: the webhooks' setting, off.
    await expect(gate.assertHost('localhost', false)).rejects.toThrow(OutboundAddressRefusedError);
  });
});

describe('OutboundGate.resolve and lookup (connecting)', () => {
  it('gives the checked addresses of a public name', async () => {
    const gate = new OutboundGate('public-only', resolveTo('93.184.215.14', '2606:4700::1111'));
    expect(await gate.resolve('api.example.com')).toEqual([
      { address: '93.184.215.14', family: 4 },
      { address: '2606:4700::1111', family: 6 },
    ]);
  });

  it.each([
    ['10.0.0.5'],
    ['169.254.169.254'],
    ['::ffff:127.0.0.1'],
    ['fd00::1'],
    ['93.184.215.14', '127.0.0.1'],
  ])('refuses a name resolving to %s', async (...addresses) => {
    const gate = new OutboundGate('public-only', resolveTo(...addresses));
    await expect(gate.resolve('api.example.com')).rejects.toThrow(OutboundAddressRefusedError);
  });

  it('refuses literal addresses, in any spelling, without a resolver', async () => {
    const gate = new OutboundGate('public-only', unresolved);
    await expect(gate.resolve('127.0.0.1')).rejects.toThrow(OutboundAddressRefusedError);
    await expect(gate.resolve('2130706433')).rejects.toThrow(OutboundAddressRefusedError);
    await expect(gate.resolve('[::1]')).rejects.toThrow(OutboundAddressRefusedError);
    await expect(gate.resolve('user@example.com')).rejects.toThrow(OutboundAddressRefusedError);
    expect(await gate.resolve('8.8.8.8')).toEqual([{ address: '8.8.8.8', family: 4 }]);
  });

  it('refuses what a name became since it was saved (rebinding)', async () => {
    const answers = ['93.184.215.14', '10.0.0.5'];
    const gate = new OutboundGate('public-only', async () => [
      { address: answers.shift() ?? '10.0.0.5', family: 4 },
    ]);
    await expect(gate.assertHost('rebind.example.com')).resolves.toBeUndefined();
    await expect(gate.resolve('rebind.example.com')).rejects.toThrow(OutboundAddressRefusedError);
  });

  it('hands a socket the addresses it checked, or a coded error', async () => {
    const open = new OutboundGate('public-only', resolveTo('93.184.215.14'));
    expect(await lookup(open, false)).toEqual({ address: '93.184.215.14', family: 4 });
    expect(await lookup(open, true)).toEqual({
      address: [{ address: '93.184.215.14', family: 4 }],
      family: undefined,
    });
    const closed = new OutboundGate('public-only', resolveTo('10.0.0.5'));
    expect(await lookup(closed, true)).toEqual({ code: OUTBOUND_ADDRESS_REFUSED_CODE });
    expect(await lookup(new OutboundGate('public-only', unresolved), true)).toEqual({
      code: 'ENOTFOUND',
    });
    expect(await lookup(new OutboundGate('public-only', resolveTo()), true)).toEqual({
      code: 'ENOTFOUND',
    });
  });
});

describe('OutboundGate.fetch', () => {
  it('fetches through the checked address, with the body and headers', async () => {
    const response = await loopbackGate().fetch()(`http://provider.example.com:${port}/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code: 'abc' }),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      echoed: 'code=abc',
      type: 'application/x-www-form-urlencoded',
    });
    expect(received).toEqual(['POST /token']);
  });

  it('follows no redirect: the answer is returned as it is, or refused', async () => {
    const fetchGuarded = loopbackGate().fetch();
    const response = await fetchGuarded(`http://provider.example.com:${port}/moved`);
    expect(response.status).toBe(302);
    await expect(
      fetchGuarded(`http://provider.example.com:${port}/moved`, { redirect: 'error' }),
    ).rejects.toThrow(TypeError);
    // Only the first hop was ever requested.
    expect(received).toEqual(['GET /moved', 'GET /moved']);
  });

  it('gives up on an answer larger than its limit', async () => {
    await expect(
      loopbackGate().fetch({ maxBytes: 1024 })(`http://provider.example.com:${port}/large`),
    ).rejects.toThrow();
  });

  it.each([
    'http://127.0.0.1:PORT/',
    'http://2130706433:PORT/',
    'http://0x7f.1:PORT/',
    'http://[::1]:PORT/',
    'http://[::ffff:127.0.0.1]:PORT/',
    'http://localhost:PORT/',
    'http://169.254.169.254/latest/meta-data',
    'http://provider.example.com:PORT/',
  ])('refuses %s on an operated instance, before any connection', async (template) => {
    // Every name resolves to this test's own server: a refusal is the gate's, not the network's.
    const gate = new OutboundGate('public-only', resolveTo('127.0.0.1'));
    await expect(gate.fetch()(template.replace('PORT', String(port)))).rejects.toThrow(
      OutboundAddressRefusedError,
    );
    expect(received).toHaveLength(0);
  });

  it('refuses a name that rebinds between two fetches', async () => {
    // "Public" for the first fetch is this test's server; then the name turns private.
    const answers = [true, false];
    const gate = new OutboundGate('operator-choice', resolveTo('127.0.0.1'));
    const rebinding = new OutboundGate('public-only', async () => {
      if (answers.shift()) {
        throw Object.assign(new Error('not found'), { code: 'ENOTFOUND' });
      }
      return [{ address: '127.0.0.1', family: 4 }];
    });
    await expect(rebinding.assertHost('rebind.example.com')).resolves.toBeUndefined();
    await expect(rebinding.fetch()(`http://rebind.example.com:${port}/`)).rejects.toThrow(
      OutboundAddressRefusedError,
    );
    expect(received).toHaveLength(0);
    expect((await gate.fetch()(`http://rebind.example.com:${port}/`)).status).toBe(200);
  });

  it('refuses credentials in the URL, as the platform fetch does', async () => {
    const gate = new OutboundGate('operator-choice', resolveTo('127.0.0.1'));
    await expect(gate.fetch()(`http://user:pass@provider.example.com:${port}/`)).rejects.toThrow(
      TypeError,
    );
    expect(received).toHaveLength(0);
  });

  it('fetches nothing but HTTP and HTTPS', async () => {
    await expect(loopbackGate().fetch()('file:///etc/passwd')).rejects.toThrow(TypeError);
  });
});

describe('OutboundGate.run', () => {
  it('guards the global fetch of everything it runs, on an operated instance', async () => {
    const platformFetch = globalThis.fetch;
    const gate = new OutboundGate('public-only', resolveTo('127.0.0.1'));
    // A library calling the global fetch, however deep.
    const library = async () => {
      await Promise.resolve();
      return fetch(`http://provider.example.com:${port}/userinfo`);
    };
    await expect(gate.run(library)).rejects.toThrow(OutboundAddressRefusedError);
    await expect(gate.run(() => fetch(`http://127.0.0.1:${port}/userinfo`))).rejects.toThrow(
      OutboundAddressRefusedError,
    );
    expect(received).toHaveLength(0);
    // Outside, the platform's fetch answers, unchanged.
    expect(platformFetch).not.toBe(undefined);
    expect((await fetch(`http://127.0.0.1:${port}/outside`)).status).toBe(200);
    expect(received).toEqual(['GET /outside']);
  });

  it('keeps two concurrent runs apart', async () => {
    const operated = new OutboundGate('public-only', resolveTo('127.0.0.1'));
    const selfHosted = new OutboundGate('operator-choice', resolveTo('127.0.0.1'));
    const url = `http://127.0.0.1:${port}/concurrent`;
    const [refused, answered] = await Promise.allSettled([
      operated.run(() => fetch(url)),
      selfHosted.run(() => fetch(url)),
    ]);
    expect(refused.status).toBe('rejected');
    expect(answered.status).toBe('fulfilled');
  });

  it('runs the work unchanged on a self-hosted instance', async () => {
    const gate = new OutboundGate('operator-choice', unresolved);
    const response = await gate.run(() => fetch(`http://127.0.0.1:${port}/local`));
    expect(response.status).toBe(200);
  });
});
