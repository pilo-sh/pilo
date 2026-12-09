import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { OutboundGate, type Resolver } from '@pilo/outbound';
import { NodeWebhookTransport } from './node-webhook-transport.js';

const received: { path: string; headers: IncomingHttpHeaders; body: string }[] = [];
let server: Server;
let port: number;

beforeAll(async () => {
  server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk: Buffer) => {
      body += chunk.toString();
    });
    request.on('end', () => {
      received.push({ path: request.url ?? '', headers: request.headers, body });
      if (request.url === '/slow') {
        return;
      }
      if (request.url === '/moved') {
        response.writeHead(302, { location: '/events' }).end();
        return;
      }
      response.writeHead(204).end();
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
  (...addresses: string[]) =>
  async () =>
    addresses.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
const selfHosted = (resolver: Resolver) => new OutboundGate('operator-choice', resolver);
const operated = (resolver: Resolver) => new OutboundGate('public-only', resolver);
const request = (url: string, allowPrivateAddresses: boolean) => ({
  url,
  headers: { 'webhook-id': 'evt_1' },
  body: '{"type":"purchase.completed"}',
  allowPrivateAddresses,
});

describe('NodeWebhookTransport', () => {
  it('posts the signed body when private addresses are allowed', async () => {
    const transport = new NodeWebhookTransport(selfHosted(resolveTo('127.0.0.1')));
    const outcome = await transport.send(request(`http://localhost:${port}/events`, true));
    expect(outcome).toMatchObject({ httpStatus: 204, error: null });
    expect(received).toHaveLength(1);
    expect(received[0]?.headers).toMatchObject({
      'content-type': 'application/json',
      'webhook-id': 'evt_1',
    });
    expect(received[0]?.body).toBe('{"type":"purchase.completed"}');
  });

  it('refuses the instance network, plain HTTP and names resolving to it', async () => {
    const refused = { httpStatus: null, error: 'ADDRESS_REFUSED' };
    const transport = new NodeWebhookTransport(selfHosted(resolveTo('10.0.0.5')));
    expect(await transport.send(request(`http://127.0.0.1:${port}/events`, false))).toMatchObject(
      refused,
    );
    expect(await transport.send(request('https://[::1]/events', false))).toMatchObject(refused);
    expect(await transport.send(request('https://hooks.example.com/', false))).toMatchObject(
      refused,
    );
    // One private address among public ones is enough to refuse.
    const mixed = new NodeWebhookTransport(
      selfHosted(resolveTo('93.184.215.14', '169.254.169.254')),
    );
    expect(await mixed.send(request('https://hooks.example.com/', false))).toMatchObject(refused);
    expect(received).toHaveLength(0);
  });

  it('follows no redirect', async () => {
    const transport = new NodeWebhookTransport(selfHosted(resolveTo('127.0.0.1')));
    const outcome = await transport.send(request(`http://localhost:${port}/moved`, true));
    expect(outcome).toMatchObject({ httpStatus: 302, error: null });
    expect(received.map((entry) => entry.path)).toEqual(['/moved']);
  });

  it('gives up after its timeout', async () => {
    const transport = new NodeWebhookTransport(selfHosted(resolveTo('127.0.0.1')), 100);
    const outcome = await transport.send(request(`http://localhost:${port}/slow`, true));
    expect(outcome).toMatchObject({ httpStatus: null, error: 'TIMEOUT' });
    expect(outcome.durationMs).toBeGreaterThanOrEqual(90);
  });

  it('tells an unknown name from a refused connection', async () => {
    const unknown = new NodeWebhookTransport(
      selfHosted(async () => {
        throw Object.assign(new Error('not found'), { code: 'ENOTFOUND' });
      }),
    );
    expect(await unknown.send(request('https://nowhere.example.com/', false))).toMatchObject({
      error: 'UNRESOLVED',
    });
    const closed = new NodeWebhookTransport(selfHosted(resolveTo('127.0.0.1')));
    expect(await closed.send(request('http://localhost:1/events', true))).toMatchObject({
      error: 'CONNECTION_FAILED',
    });
  });

  it('refuses private addresses on an operated instance, whatever the stored setting', async () => {
    const refused = { httpStatus: null, error: 'ADDRESS_REFUSED' };
    const transport = new NodeWebhookTransport(operated(resolveTo('127.0.0.1')));
    expect(await transport.send(request(`http://localhost:${port}/events`, true))).toMatchObject(
      refused,
    );
    expect(await transport.send(request('https://hooks.example.com/', true))).toMatchObject(
      refused,
    );
    expect(await transport.send(request('https://169.254.169.254/', true))).toMatchObject(refused);
    expect(received).toHaveLength(0);
  });

  it('refuses a name that now resolves to a private address (rebinding)', async () => {
    const answers = ['93.184.215.14', '10.0.0.5'];
    const gate = operated(async () => [{ address: answers.shift() ?? '10.0.0.5', family: 4 }]);
    // Saving the endpoint saw a public address; the delivery sees what the name became.
    await expect(gate.assertHost('hooks.example.com')).resolves.toBeUndefined();
    const outcome = await new NodeWebhookTransport(gate).send(
      request('https://hooks.example.com/', false),
    );
    expect(outcome).toMatchObject({ httpStatus: null, error: 'ADDRESS_REFUSED' });
  });
});
