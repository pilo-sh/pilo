import 'reflect-metadata';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ConsoleController } from './console.controller.js';
import { ConsoleFiles } from './console-files.js';
import { consoleAtRoot } from './console-root.js';
import { AuthenticationFailures } from './authentication-failures.js';
import { ErrorEnvelopeFilter } from './error-envelope.filter.js';

const PAGE = '<!doctype html><title>console</title>';

let directory: string;
let app: INestApplication | undefined;

beforeAll(() => {
  directory = mkdtempSync(join(tmpdir(), 'console-'));
  mkdirSync(join(directory, 'assets'));
  writeFileSync(join(directory, '200.html'), PAGE);
  writeFileSync(join(directory, 'index.html'), PAGE);
  writeFileSync(join(directory, 'assets', 'entry.abc123.js'), 'console.log(1)');
  writeFileSync(join(directory, 'favicon.svg'), '<svg/>');
});

afterAll(() => rmSync(directory, { recursive: true, force: true }));

afterEach(async () => {
  await app?.close();
  app = undefined;
});

async function serve(files: ConsoleFiles, consoleHost?: string): Promise<INestApplication> {
  const module = await Test.createTestingModule({
    controllers: [ConsoleController],
    providers: [
      { provide: ConsoleFiles, useValue: files },
      // Only authentication failures reach it; the console has none.
      { provide: AuthenticationFailures, useValue: {} },
      { provide: APP_FILTER, useClass: ErrorEnvelopeFilter },
    ],
  }).compile();
  app = module.createNestApplication();
  app.use(consoleAtRoot(consoleHost));
  await app.init();
  return app;
}

describe('ConsoleController', () => {
  it('leads the root to the console', async () => {
    const server = (await serve(new ConsoleFiles(directory, undefined))).getHttpServer();
    const response = await request(server).get('/');
    expect(response.status).toBe(302);
    expect(response.headers.location).toBe('/console/');
  });

  it('serves the console page for the console and its client-side routes, revalidated', async () => {
    const server = (await serve(new ConsoleFiles(directory, undefined))).getHttpServer();
    for (const path of ['/console', '/console/', '/console/customers/org_1']) {
      const response = await request(server).get(path);
      expect(response.status, path).toBe(200);
      expect(response.text, path).toBe(PAGE);
      expect(response.headers['content-type'], path).toMatch(/^text\/html/);
      expect(response.headers['cache-control'], path).toBe('no-cache');
      expect(response.headers['x-frame-options'], path).toBe('DENY');
      expect(response.headers['x-content-type-options'], path).toBe('nosniff');
    }
  });

  it('lets the page call its own origin only, and the platform too in cloud mode (#379)', async () => {
    const alone = (await serve(new ConsoleFiles(directory, undefined))).getHttpServer();
    for (const path of ['/console/', '/console/sign-in', '/console/assets/entry.abc123.js']) {
      const response = await request(alone).get(path);
      expect(response.headers['content-security-policy'], path).toBe("connect-src 'self'");
    }
    await app?.close();
    const cloud = (
      await serve(
        new ConsoleFiles(directory, undefined, 'https://platform.example.com/platform/v1'),
      )
    ).getHttpServer();
    for (const path of ['/console/', '/console/sign-up', '/console/assets/entry.abc123.js']) {
      const response = await request(cloud).get(path);
      expect(response.headers['content-security-policy'], path).toBe(
        "connect-src 'self' https://platform.example.com",
      );
    }
  });

  it('serves built assets, hashed ones cached for good', async () => {
    const server = (await serve(new ConsoleFiles(directory, undefined))).getHttpServer();
    const asset = await request(server).get('/console/assets/entry.abc123.js');
    expect(asset.status).toBe(200);
    expect(asset.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    const icon = await request(server).get('/console/favicon.svg');
    expect(icon.status).toBe(200);
    expect(icon.headers['cache-control']).toBe('no-cache');
  });

  it('answers 404 for a missing file and never reads outside the build', async () => {
    const server = (await serve(new ConsoleFiles(directory, undefined))).getHttpServer();
    for (const path of [
      '/console/assets/missing.js',
      '/console/../package.json',
      '/console/%2e%2e/%2e%2e/package.json',
      '/console/..%2f..%2fpackage.json',
    ]) {
      const response = await request(server).get(path);
      expect(response.status, path).toBe(404);
      expect(response.body, path).toMatchObject({ code: 'NOT_FOUND' });
    }
  });

  it('answers only on CONSOLE_HOST when it is set', async () => {
    const server = (await serve(new ConsoleFiles(directory, 'admin.example.com'))).getHttpServer();
    const on = await request(server).get('/console/').set('Host', 'admin.example.com');
    expect(on.status).toBe(302);
    expect(on.headers.location).toBe('/');
    for (const path of ['/', '/console/', '/console/assets/entry.abc123.js']) {
      const off = await request(server).get(path).set('Host', 'api.example.com');
      expect(off.status, path).toBe(404);
    }
  });

  it('has no console without a build', async () => {
    const server = (
      await serve(new ConsoleFiles(join(directory, 'missing'), undefined))
    ).getHttpServer();
    for (const path of ['/', '/console/', '/console/customers']) {
      expect((await request(server).get(path)).status, path).toBe(404);
    }
  });

  describe('at the root of CONSOLE_HOST (#323)', () => {
    const host = 'admin.example.com';
    const files = () => new ConsoleFiles(directory, host);

    it('serves the console page at the root and for its client-side routes', async () => {
      const server = (await serve(files(), host)).getHttpServer();
      for (const path of ['/', '/customers/org_1', '/setup', '/customers?page=2']) {
        const response = await request(server).get(path).set('Host', host);
        expect(response.status, path).toBe(200);
        expect(response.text, path).toBe(PAGE);
        expect(response.headers['x-frame-options'], path).toBe('DENY');
      }
    });

    it('sends a page asked under /console to the root, its query kept', async () => {
      const server = (await serve(files(), host)).getHttpServer();
      const redirects = {
        '/console': '/',
        '/console/': '/',
        '/console?page=2': '/?page=2',
        '/console/setup': '/setup',
        '/console/customers/org_1?page=2': '/customers/org_1?page=2',
        // Never to another site: `//host` and `/\host` are other sites' addresses.
        '/console//evil': '/evil',
        '/console///evil': '/evil',
        '/console/%5Cevil': '/%5Cevil',
      };
      for (const [path, location] of Object.entries(redirects)) {
        const response = await request(server).get(path).set('Host', host);
        expect(response.status, path).toBe(302);
        expect(response.headers.location, path).toBe(location);
      }
    });

    it("keeps the console's files under /console", async () => {
      const server = (await serve(files(), host)).getHttpServer();
      const asset = await request(server).get('/console/assets/entry.abc123.js').set('Host', host);
      expect(asset.status).toBe(200);
      expect(asset.headers['cache-control']).toBe('public, max-age=31536000, immutable');
      expect((await request(server).get('/console/favicon.svg').set('Host', host)).status).toBe(
        200,
      );
      expect((await request(server).get('/console/index.html').set('Host', host)).text).toBe(PAGE);
      expect((await request(server).get('/console/missing.js').set('Host', host)).status).toBe(404);
    });

    it("never takes the API's own paths, nor a request that is not a page", async () => {
      const server = (await serve(files(), host)).getHttpServer();
      for (const path of ['/v1/organizations', '/health/live', '/openapi.json', '/docs']) {
        const response = await request(server).get(path).set('Host', host);
        expect(response.status, path).toBe(404);
        expect(response.text, path).not.toBe(PAGE);
      }
      expect((await request(server).post('/customers').set('Host', host)).status).toBe(404);
    });

    it('changes nothing off the console host, or without CONSOLE_HOST', async () => {
      const onHost = (await serve(files(), host)).getHttpServer();
      expect((await request(onHost).get('/customers').set('Host', 'api.example.com')).status).toBe(
        404,
      );
      await app?.close();
      const anyHost = (await serve(new ConsoleFiles(directory, undefined))).getHttpServer();
      const root = await request(anyHost).get('/');
      expect(root.status).toBe(302);
      expect(root.headers.location).toBe('/console/');
      expect((await request(anyHost).get('/customers')).status).toBe(404);
      expect((await request(anyHost).get('/console/customers')).text).toBe(PAGE);
    });
  });
});
