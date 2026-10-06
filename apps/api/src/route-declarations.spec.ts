import 'reflect-metadata';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { ModulesContainer } from '@nestjs/core';
import { loadApiConfig } from '@pilo-platform/config';
import { ADMIN_AREAS, ADMIN_SCOPE_METADATA, ROUTE_AUDIENCE_METADATA } from '@pilo-platform/http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadAdminTrustPolicy } from './admin-trust-policy.js';
import { OPENAPI_GENERATION_ENV } from './api.constants.js';
import { createApp } from './app.js';

interface DeclaredRoute {
  route: string;
  audience: unknown;
  scope: unknown;
}

// The only routes reachable without a credential (ADR-013 § 1).
const PUBLIC_ROUTES = [
  'GET /health/live',
  'GET /health/ready',
  'POST /billing/webhooks/:provider/:configurationKey',
];
const ADMIN_SCOPES = new Set<unknown>(
  Object.values(ADMIN_AREAS).flatMap((area) => [area.read, area.write]),
);

const joinPath = (...parts: unknown[]) =>
  `/${parts
    .filter((part): part is string => typeof part === 'string' && part !== '' && part !== '/')
    .map((part) => part.replace(/^\/|\/$/g, ''))
    .join('/')}`;

// Every route the API actually serves, read from the running application's controllers.
let routes: DeclaredRoute[] = [];
let close: () => Promise<void>;

beforeAll(async () => {
  const app = await createApp(loadApiConfig(OPENAPI_GENERATION_ENV), loadAdminTrustPolicy());
  close = () => app.close();
  for (const module of app.get(ModulesContainer).values()) {
    for (const { metatype } of module.controllers.values()) {
      if (typeof metatype !== 'function') {
        continue;
      }
      const prototype = metatype.prototype as Record<string, unknown>;
      for (const name of Object.getOwnPropertyNames(prototype)) {
        const handler = prototype[name];
        const method: unknown =
          typeof handler === 'function' ? Reflect.getMetadata(METHOD_METADATA, handler) : undefined;
        if (typeof handler !== 'function' || typeof method !== 'number') {
          continue;
        }
        routes.push({
          route: `${RequestMethod[method]} ${joinPath(
            Reflect.getMetadata(PATH_METADATA, metatype),
            Reflect.getMetadata(PATH_METADATA, handler),
          )}`,
          audience:
            Reflect.getMetadata(ROUTE_AUDIENCE_METADATA, handler) ??
            Reflect.getMetadata(ROUTE_AUDIENCE_METADATA, metatype),
          scope: Reflect.getMetadata(ADMIN_SCOPE_METADATA, handler),
        });
      }
    }
  }
});

afterAll(async () => {
  await close();
  routes = [];
});

// Default deny, declared per route (ADR-013 § 7).
describe('route declarations', () => {
  it('finds the served routes', () => {
    expect(routes.length).toBeGreaterThan(100);
  });

  it('declares an audience on every route', () => {
    expect(
      routes.filter((route) => !['admin', 'runtime', 'public'].includes(route.audience as string)),
    ).toEqual([]);
  });

  it('keeps public routes to health checks and provider webhooks', () => {
    expect(
      routes
        .filter((route) => route.audience === 'public')
        .map((route) => route.route)
        .toSorted(),
    ).toEqual(PUBLIC_ROUTES.toSorted());
  });

  it('declares a scope of the admin catalog on every admin route', () => {
    expect(
      routes.filter((route) => route.audience === 'admin' && !ADMIN_SCOPES.has(route.scope)),
    ).toEqual([]);
  });

  it('serves the admin audience under /admin only, and only it', () => {
    expect(
      routes.filter(
        (route) =>
          (route.audience === 'admin') !== route.route.split(' ')[1]?.startsWith('/admin/'),
      ),
    ).toEqual([]);
  });

  it('declares no admin scope outside the admin audience', () => {
    expect(
      routes.filter((route) => route.audience !== 'admin' && route.scope !== undefined),
    ).toEqual([]);
  });
});
