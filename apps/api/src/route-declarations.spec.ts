import 'reflect-metadata';
import { METHODS } from 'node:http';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { ModulesContainer } from '@nestjs/core';
import { loadApiConfig } from '@pilo/config';
import {
  ADMIN_AREAS,
  ADMIN_KEY_REFUSED_SCOPES,
  ADMIN_KEY_SCOPES,
  DATA_SCOPE_TEMPLATES,
  ROUTE_AUDIENCE_METADATA,
  ROUTE_ADDITIONAL_SCOPES_METADATA,
  ROUTE_INSTANCE_LEVEL_METADATA,
  ROUTE_SCOPE_METADATA,
  ROUTE_SESSION_ONLY_METADATA,
  RUNTIME_AREAS,
  RUNTIME_GRANT_SCOPE_PREFIX,
} from '@pilo/http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { OPENAPI_GENERATION_ENV, UNVERSIONED_ROUTES } from './api.constants.js';
import { createApp } from './app.js';

// What Express exposes of its stack (Express 5 router layers).
interface ExpressLayer {
  name: string;
  slash: boolean;
  route?: { path: string; methods: Record<string, boolean> };
  handle: { length: number; stack?: ExpressLayer[] };
}

interface DeclaredRoute {
  route: string;
  audience: unknown;
  scope: unknown;
  additionalScopes: unknown;
  instanceLevel: unknown;
  sessionOnly: unknown;
}

// The only routes reachable without a credential (ADR-013 § 1): the console's static files hold no
// data, everything they show comes from authorized API routes.
const PUBLIC_ROUTES = [
  'GET /',
  'GET /console',
  'GET /console/*path',
  'GET /health/live',
  'GET /health/ready',
  'GET /openapi.json',
  'GET /docs',
  'POST /billing/webhooks/:provider/:configurationKey',
  // An uploaded organization logo, for an image tag (ADR-026 § 3).
  'GET /organization-logos/:logoId',
  // An uploaded account photo (ADR-027 § 2).
  'GET /account-avatars/:avatarId',
];
// The console's routes without a credential (ADR-015 § 4): its first run and its sign-in, on the
// console's host only.
const ADMIN_PUBLIC_ROUTES = [
  'GET /admin/console',
  'GET /admin/setup',
  'POST /admin/setup',
  'POST /admin/session',
  'POST /admin/session/exchange',
];
// The console's session itself, open to any signed-in admin whatever their role.
const ADMIN_SESSION_ROUTES = [
  'GET /admin/me',
  'GET /admin/session',
  'DELETE /admin/session',
  'PUT /admin/session/password',
];
// Admin routes that act in a second area, and so require its scope beside their own.
const ADDITIONAL_SCOPE_ROUTES = {
  // Importing a provider's products creates catalog products and prices (#437).
  'POST /admin/billing/provider-catalog/import': ['admin.catalog.write'],
};
const CONSOLE_AUDIENCES = ['admin', 'admin-session', 'admin-public'];
// The operator API (ADR-022 §§ 5 and 9): the operator key alone, on an instance that has one.
const OPERATOR_ROUTES = [
  'POST /operator/applications',
  'DELETE /operator/applications/:applicationId',
  'GET /operator/principals/:externalId/applications',
  'PUT /operator/applications/:applicationId/principals/:externalId',
  'DELETE /operator/applications/:applicationId/principals/:externalId',
  'POST /operator/principals/:externalId/sessions',
  // Admin keys made for a person (ADR-030).
  'POST /operator/applications/:applicationId/principals/:externalId/admin-keys',
  'GET /operator/principals/:externalId/admin-keys',
  'DELETE /operator/applications/:applicationId/admin-keys/:id',
  'PATCH /operator/principals/:externalId',
  'DELETE /operator/principals/:externalId',
  'PATCH /operator/applications/:applicationId',
  'PUT /operator/groups/:groupExternalId',
  'GET /operator/groups/:groupExternalId',
  'DELETE /operator/groups/:groupExternalId',
  'GET /operator/groups/:groupExternalId/principals',
  'PUT /operator/groups/:groupExternalId/principals/:externalId',
  'DELETE /operator/groups/:groupExternalId/principals/:externalId',
];
// The routes about the instance as a whole (ADR-022 § 8): they do not exist on an operated
// instance, whose people manage an application. Its first run, signing in with a password and
// changing it, managing admins from the console, and what only whoever runs the instance decides.
const INSTANCE_LEVEL_ROUTES = [
  'GET /admin/setup',
  'POST /admin/setup',
  'POST /admin/session',
  'PUT /admin/session/password',
  'POST /admin/admins',
  'PATCH /admin/admins/:id',
  'DELETE /admin/admins/:id',
  'PUT /admin/webhooks/settings',
];
// The admin routes a console session alone opens (ADR-024 § 6): creating, listing and revoking the
// admin API keys. No bearer credential is read there.
const SESSION_ONLY_ROUTES = [
  'POST /admin/admin-keys',
  'GET /admin/admin-keys',
  'DELETE /admin/admin-keys/:id',
  'GET /admin/me/notifications',
  'PUT /admin/me/notifications',
];
// The admin routes no admin API key opens, whatever its scopes (ADR-024 § 5): who administers the
// application, the admin keys, creating and revoking runtime API keys, and what is about the
// instance as a whole. A new one is a deliberate change.
const ADMIN_KEY_REFUSED_ROUTES = [
  'GET /admin/admins',
  'POST /admin/admins',
  'PATCH /admin/admins/:id',
  'DELETE /admin/admins/:id',
  'POST /admin/admin-keys',
  'GET /admin/admin-keys',
  'DELETE /admin/admin-keys/:id',
  'POST /admin/api-keys',
  'PATCH /admin/api-keys/:id',
  'DELETE /admin/api-keys/:id',
  'PUT /admin/webhooks/settings',
  'GET /admin/me/notifications',
  'PUT /admin/me/notifications',
];
// Middleware Express runs outside Nest's routing, in order: Nest's response hook, the request id,
// the console page rewrite (#323, routes only to the console's own route), the body parsers, Nest's
// error handler. Nothing else may be mounted with app.use (ADR-013 § 7).
const EXPRESS_MIDDLEWARE = [
  '<anonymous>',
  // An organization logo, uploaded as the image itself (ADR-026).
  'rawParser',
  'requestIdMiddleware',
  'consoleAtRootMiddleware',
  'jsonParser',
  'urlencodedParser',
  '<anonymous>',
];
// Nest mounts its not-found handler on every route left outside the global prefix, for every
// method, so that a method miss there still reaches the exception layer: not an application route.
const answersEveryMethod = (layer: ExpressLayer) =>
  METHODS.every((method) => layer.route?.methods[method.toLowerCase()] === true);
const ADMIN_SCOPES = new Set<unknown>(
  Object.values(ADMIN_AREAS).flatMap((area) => [area.read, area.write]),
);
const RUNTIME_SCOPES = new Set<unknown>(
  Object.values(RUNTIME_AREAS).flatMap((area) => [area.read, area.write]),
);
// Data routes declare a scope template, resolved per request from their collection (ADR-014 § 5).
const DATA_TEMPLATES = new Set<unknown>(Object.values(DATA_SCOPE_TEMPLATES));
const COLLECTION_SEGMENT = '/:collection/';

// A runtime route's scope is one of the runtime catalog, or a data template on a route mounted on a
// collection, read on GET and write otherwise.
function hasRuntimeScope(route: DeclaredRoute): boolean {
  if (RUNTIME_SCOPES.has(route.scope)) {
    return true;
  }
  const [method, path = ''] = route.route.split(' ');
  return (
    DATA_TEMPLATES.has(route.scope) &&
    `${path}/`.includes(COLLECTION_SEGMENT) &&
    route.scope === (method === 'GET' ? DATA_SCOPE_TEMPLATES.read : DATA_SCOPE_TEMPLATES.write)
  );
}

const routesOf = (audience: string) =>
  routes
    .filter((route) => route.audience === audience)
    .map((route) => route.route)
    .toSorted();

const runtimeRoute = (method: string, path: string, scope: string): DeclaredRoute => ({
  route: `${method} ${path}`,
  audience: 'runtime',
  scope,
  additionalScopes: undefined,
  instanceLevel: undefined,
  sessionOnly: undefined,
});

const joinPath = (...parts: unknown[]) =>
  `/${parts
    .filter((part): part is string => typeof part === 'string' && part !== '' && part !== '/')
    .map((part) => part.replace(/^\/|\/$/g, ''))
    .join('/')}`;

// Every route the API actually serves, read from the running application's controllers.
let routes: DeclaredRoute[] = [];
let expressStack: ExpressLayer[] = [];
let close: () => Promise<void>;

beforeAll(async () => {
  // With the API reference enabled: every route the API can serve.
  const app = await createApp(
    loadApiConfig({ ...OPENAPI_GENERATION_ENV, API_DOCS_ENABLED: 'true' }),
  );
  await app.init();
  close = () => app.close();
  expressStack = (app.getHttpAdapter().getInstance() as { router: { stack: ExpressLayer[] } })
    .router.stack;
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
          scope: Reflect.getMetadata(ROUTE_SCOPE_METADATA, handler),
          additionalScopes: Reflect.getMetadata(ROUTE_ADDITIONAL_SCOPES_METADATA, handler),
          instanceLevel: Reflect.getMetadata(ROUTE_INSTANCE_LEVEL_METADATA, handler),
          sessionOnly: Reflect.getMetadata(ROUTE_SESSION_ONLY_METADATA, handler),
        });
      }
    }
  }
});

afterAll(async () => {
  await close();
  routes = [];
  expressStack = [];
});

// Default deny, declared per route (ADR-013 § 7).
describe('route declarations', () => {
  it('finds the served routes', () => {
    expect(routes.length).toBeGreaterThan(100);
  });

  it('declares an audience on every route', () => {
    expect(
      routes.filter(
        (route) =>
          ![...CONSOLE_AUDIENCES, 'operator', 'runtime', 'public'].includes(
            route.audience as string,
          ),
      ),
    ).toEqual([]);
  });

  it('keeps public routes to health checks, provider webhooks, images and the console files', () => {
    expect(
      routes
        .filter((route) => route.audience === 'public')
        .map((route) => route.route)
        .toSorted(),
    ).toEqual(PUBLIC_ROUTES.toSorted());
  });

  it("keeps the console's routes without a credential to its first run and sign-in", () => {
    expect(routesOf('admin-public')).toEqual(ADMIN_PUBLIC_ROUTES.toSorted());
    expect(routesOf('admin-session')).toEqual(ADMIN_SESSION_ROUTES.toSorted());
  });

  it('declares no scope on the console session routes', () => {
    expect(
      routes.filter(
        (route) =>
          ['admin-session', 'admin-public'].includes(route.audience as string) &&
          route.scope !== undefined,
      ),
    ).toEqual([]);
  });

  it('declares a scope of the admin catalog on every admin route', () => {
    expect(
      routes.filter((route) => route.audience === 'admin' && !ADMIN_SCOPES.has(route.scope)),
    ).toEqual([]);
  });

  it('requires a second admin scope only on the listed routes, each of the admin catalog', () => {
    const declaring = routes.filter((route) => route.additionalScopes !== undefined);
    expect(
      Object.fromEntries(declaring.map((route) => [route.route, route.additionalScopes])),
    ).toEqual(ADDITIONAL_SCOPE_ROUTES);
    expect(declaring.filter((route) => route.audience !== 'admin')).toEqual([]);
    expect(
      declaring.filter(
        (route) =>
          !Array.isArray(route.additionalScopes) ||
          route.additionalScopes.length === 0 ||
          route.additionalScopes.some((scope) => !ADMIN_SCOPES.has(scope)),
      ),
    ).toEqual([]);
  });

  it("serves the console's audiences under /admin only, and only them", () => {
    expect(
      routes.filter(
        (route) =>
          CONSOLE_AUDIENCES.includes(route.audience as string) !==
          route.route.split(' ')[1]?.startsWith('/admin/'),
      ),
    ).toEqual([]);
  });

  it('serves the operator API under /operator only, and only its listed routes, without a scope', () => {
    expect(routesOf('operator')).toEqual(OPERATOR_ROUTES.toSorted());
    expect(
      routes.filter(
        (route) =>
          (route.audience === 'operator') !== route.route.split(' ')[1]?.startsWith('/operator/'),
      ),
    ).toEqual([]);
    expect(
      routes.filter((route) => route.audience === 'operator' && route.scope !== undefined),
    ).toEqual([]);
  });

  it("keeps the instance-level routes to the listed ones, all of them the console's", () => {
    const instanceLevel = routes.filter((route) => route.instanceLevel !== undefined);
    expect(instanceLevel.map((route) => route.route).toSorted()).toEqual(
      INSTANCE_LEVEL_ROUTES.toSorted(),
    );
    expect(
      instanceLevel.filter(
        (route) =>
          route.instanceLevel !== true || !CONSOLE_AUDIENCES.includes(route.audience as string),
      ),
    ).toEqual([]);
  });

  it('opens the listed admin routes to a console session only', () => {
    const sessionOnly = routes.filter((route) => route.sessionOnly !== undefined);
    expect(sessionOnly.map((route) => route.route).toSorted()).toEqual(
      SESSION_ONLY_ROUTES.toSorted(),
    );
    expect(
      sessionOnly.filter((route) => route.sessionOnly !== true || route.audience !== 'admin'),
    ).toEqual([]);
  });

  it('keeps admin API keys off the listed routes, and only them (ADR-024 § 5)', () => {
    const refused = routes.filter(
      (route) =>
        route.audience === 'admin' &&
        (route.instanceLevel === true ||
          route.sessionOnly === true ||
          [route.scope, ...((route.additionalScopes as unknown[] | undefined) ?? [])].some(
            (scope) => ADMIN_KEY_REFUSED_SCOPES.includes(scope as string),
          )),
    );
    expect(refused.map((route) => route.route).toSorted()).toEqual(
      ADMIN_KEY_REFUSED_ROUTES.toSorted(),
    );
    // Every other admin route requires scopes an admin key may hold.
    expect(
      routes.filter(
        (route) =>
          route.audience === 'admin' &&
          !refused.includes(route) &&
          !(ADMIN_KEY_SCOPES as readonly unknown[]).includes(route.scope),
      ),
    ).toEqual([]);
  });

  it('declares a scope of the runtime catalog on every runtime route', () => {
    expect(
      routes.filter((route) => route.audience === 'runtime' && !hasRuntimeScope(route)),
    ).toEqual([]);
  });

  it('accepts a data scope template only on a runtime route mounted on a collection', () => {
    expect(
      hasRuntimeScope(runtimeRoute('GET', '/data/:collection/records', 'data.{collection}.read')),
    ).toBe(true);
    expect(
      hasRuntimeScope(runtimeRoute('POST', '/data/:collection/records', 'data.{collection}.write')),
    ).toBe(true);
    expect(
      hasRuntimeScope(runtimeRoute('POST', '/data/:collection/records', 'data.{collection}.read')),
    ).toBe(false);
    expect(hasRuntimeScope(runtimeRoute('GET', '/projects', 'data.{collection}.read'))).toBe(false);
    expect(
      hasRuntimeScope(runtimeRoute('GET', '/data/:collection/records', 'data.notes.read')),
    ).toBe(false);
    expect(
      hasRuntimeScope(runtimeRoute('GET', '/data/:collection/records', 'data.{other}.read')),
    ).toBe(false);
    // Templates are runtime scopes: never an admin route's.
    expect(
      routes.filter(
        (declared) => declared.audience === 'admin' && DATA_TEMPLATES.has(declared.scope),
      ),
    ).toEqual([]);
  });

  it('requires no delegation scope on any route: they are capabilities of the token', () => {
    expect(
      routes.filter(
        (route) =>
          typeof route.scope === 'string' && route.scope.startsWith(RUNTIME_GRANT_SCOPE_PREFIX),
      ),
    ).toEqual([]);
  });

  it('declares no scope on public routes', () => {
    expect(
      routes.filter((route) => route.audience === 'public' && route.scope !== undefined),
    ).toEqual([]);
  });

  it('serves no route outside the Nest controllers', () => {
    const served = expressStack
      .filter((layer) => layer.route && !answersEveryMethod(layer))
      .flatMap((layer) =>
        Object.keys(layer.route?.methods ?? {}).map(
          (method) => `${method.toUpperCase()} ${layer.route?.path.replace(/^\/v1(?=\/)/, '')}`,
        ),
      );
    expect(served.toSorted()).toEqual(routes.map((route) => route.route).toSorted());
  });

  it("answers every method with Nest's not-found handler on the unversioned routes only", () => {
    const notFound = expressStack.filter(answersEveryMethod).map((layer) => layer.route?.path);
    expect(notFound.toSorted()).toEqual(
      UNVERSIONED_ROUTES.map((route) => `/${route.replace(/^\//, '')}`).toSorted(),
    );
  });

  it('mounts no middleware outside the allowlist', () => {
    const global = expressStack.filter((layer) => !layer.route && layer.slash);
    expect(global.map((layer) => layer.name)).toEqual(EXPRESS_MIDDLEWARE);
    // Nest's routers under the global prefix only hold its not-found route and error handler.
    const mounted = expressStack.filter((layer) => !layer.route && !layer.slash);
    expect(mounted.every((layer) => layer.name === 'router')).toBe(true);
    for (const nested of mounted.flatMap((layer) => layer.handle.stack ?? [])) {
      expect(nested.route ? nested.route.path : nested.handle.length).toBe(
        nested.route ? '*path' : 4,
      );
    }
  });
});
