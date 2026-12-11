import { applyDecorators, RequestMethod, SetMetadata } from '@nestjs/common';
import { METHOD_METADATA } from '@nestjs/common/constants.js';
import { ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import {
  ADMIN_AREA_TAGS,
  ADMIN_SESSION_SECURITY_SCHEME,
  ADMIN_FORBIDDEN_DESCRIPTION,
  ADMIN_READ_METHODS,
  ADMIN_SCOPE_PATTERN,
  ROUTE_ADDITIONAL_SCOPES_METADATA,
  ROUTE_SCOPE_METADATA,
  ADMIN_SECURITY_SCHEME,
  DATA_SCOPE_TEMPLATES,
  API_KEY_SECURITY_SCHEME,
  ERROR_ENVELOPE_SCHEMA,
  NOT_ON_OPERATED_INSTANCE_DESCRIPTION,
  OPERATOR_SECURITY_SCHEME,
  ROUTE_AUDIENCE_METADATA,
  ROUTE_INSTANCE_LEVEL_METADATA,
  ROUTE_SESSION_ONLY_METADATA,
  RUNTIME_FORBIDDEN_DESCRIPTION,
} from './http.constants.js';
import type {
  AdminArea,
  AdminScopeName,
  RouteAudience,
  RuntimeArea,
  RuntimeScopeName,
} from './http.types.js';

// Declares who may call a controller or route; the apps/api guard enforces it. An undecorated
// route is refused to everyone (default deny, ADR-013 § 7), and an architecture test fails the
// build before that happens (apps/api route-declarations spec).

// Sets the scope of every route of a controller of one area: the area's read scope on GET, its
// write scope otherwise, unless the route declares its own (AdminScope, RuntimeScope). The scope is
// set on every route, so the guard never derives authority at request time, and a route without a
// scope stays refused (default deny).
function scopedController(
  audience: RouteAudience,
  scheme: string,
  forbiddenDescription: string,
  area: { read: string; write: string },
  tagOf?: (scope: string) => string | undefined,
): ClassDecorator {
  return (target) => {
    SetMetadata(ROUTE_AUDIENCE_METADATA, audience)(target);
    const prototype = target.prototype as Record<string, unknown>;
    for (const name of Object.getOwnPropertyNames(prototype)) {
      const handler = prototype[name];
      const method: unknown =
        typeof handler === 'function' ? Reflect.getMetadata(METHOD_METADATA, handler) : undefined;
      if (typeof handler !== 'function' || method === undefined) {
        continue;
      }
      const declared: unknown = Reflect.getMetadata(ROUTE_SCOPE_METADATA, handler);
      const scope =
        typeof declared === 'string'
          ? declared
          : ADMIN_READ_METHODS.includes(method as RequestMethod)
            ? area.read
            : area.write;
      const additional = additionalScopesOf(handler);
      const descriptor = Object.getOwnPropertyDescriptor(prototype, name);
      const tag = tagOf?.(scope);
      // A route a console session alone opens documents that credential only (AdminSessionOnly).
      const sessionOnly = isSessionOnly(handler);
      if (descriptor) {
        applyDecorators(
          ...(tag ? [ApiTags(tag)] : []),
          SetMetadata(ROUTE_SCOPE_METADATA, scope),
          ApiSecurity(sessionOnly ? ADMIN_SESSION_SECURITY_SCHEME : scheme, [scope, ...additional]),
          ApiResponse({
            status: 403,
            description: forbiddenDescription,
            content: { 'application/json': { schema: ERROR_ENVELOPE_SCHEMA } },
          }),
        )(prototype, name, descriptor);
      }
    }
  };
}

// An admin controller of one area (ADR-013 § 4): its routes take admin tokens holding their scope.
// The API reference section of an admin route: the area of its scope.
function adminTagOf(scope: string): string | undefined {
  const area = ADMIN_SCOPE_PATTERN.exec(scope)?.[1];
  return area === undefined ? undefined : ADMIN_AREA_TAGS[area];
}

export function AdminRoute(area: AdminArea): ClassDecorator {
  return scopedController(
    'admin',
    ADMIN_SECURITY_SCHEME,
    ADMIN_FORBIDDEN_DESCRIPTION,
    area,
    adminTagOf,
  );
}

// The scope of one admin route when it differs from its controller's area.
export function AdminScope(scope: AdminScopeName): MethodDecorator {
  return SetMetadata(ROUTE_SCOPE_METADATA, scope);
}

// More admin scopes one route requires, beside its own: every one of them must be held. For a
// route of one area that also acts in another (billing importing a provider's products creates
// catalog entries): an admin who may not write there must not do it through here. The route
// stays in its controller's area for the API reference and the audit.
export function AdminAlsoRequires(...scopes: AdminScopeName[]): MethodDecorator {
  return SetMetadata(ROUTE_ADDITIONAL_SCOPES_METADATA, scopes);
}

// An admin route that a console session alone opens (ADR-024 § 6): the instance guard reads no
// bearer credential there, so neither an admin API key, an admin token nor the admin secret opens
// it, whatever its scopes. For what creates, lists or revokes the credentials of the admin API
// itself: a credential never makes or unmakes another one. The route declarations spec lists them.
export function AdminSessionOnly(): MethodDecorator {
  return SetMetadata(ROUTE_SESSION_ONLY_METADATA, true);
}

// Whether a route handler opens to a console session only.
export function isSessionOnly(handler: object): boolean {
  return Reflect.getMetadata(ROUTE_SESSION_ONLY_METADATA, handler) === true;
}

// The scopes a route handler requires beside its own; none for most routes.
export function additionalScopesOf(handler: object): string[] {
  const declared: unknown = Reflect.getMetadata(ROUTE_ADDITIONAL_SCOPES_METADATA, handler);
  return Array.isArray(declared)
    ? declared.filter((scope): scope is string => typeof scope === 'string')
    : [];
}

// A runtime controller of one area (ADR-013 § 8): its routes take API keys holding their scope.
export function RuntimeRoute(area: RuntimeArea): ClassDecorator {
  return scopedController('runtime', API_KEY_SECURITY_SCHEME, RUNTIME_FORBIDDEN_DESCRIPTION, area);
}

// The scope of one runtime route when it differs from its controller's area.
export function RuntimeScope(scope: RuntimeScopeName): MethodDecorator {
  return SetMetadata(ROUTE_SCOPE_METADATA, scope);
}

// A runtime controller of application data (ADR-014 §§ 5–6), mounted on a `:collection` path
// parameter: each route requires `data.{collection}.read` on GET, `data.{collection}.write`
// otherwise, resolved per request from the path. A key holding one collection's scopes never
// reaches another collection.
export function DataRoute(): ClassDecorator {
  return scopedController(
    'runtime',
    API_KEY_SECURITY_SCHEME,
    RUNTIME_FORBIDDEN_DESCRIPTION,
    DATA_SCOPE_TEMPLATES,
  );
}

// Only for routes that carry no credential by design: health checks, the API reference, provider
// webhooks (authenticated by their signature). The route declarations spec lists them.
export function PublicRoute(): ReturnType<typeof applyDecorators> {
  return SetMetadata(ROUTE_AUDIENCE_METADATA, 'public' satisfies RouteAudience);
}

// The console's own session routes (ADR-015 § 4): any signed-in admin, whatever their role. They
// require no admin scope: they act on the session itself (who is signed in, signing out).
export function AdminSessionRoute(): ReturnType<typeof applyDecorators> {
  return applyDecorators(
    SetMetadata(ROUTE_AUDIENCE_METADATA, 'admin-session' satisfies RouteAudience),
    ApiSecurity(ADMIN_SESSION_SECURITY_SCHEME),
  );
}

// The console's sign-in and first run: no credential, on the console's host only. The route
// declarations spec lists them.
export function AdminPublicRoute(): ReturnType<typeof applyDecorators> {
  return SetMetadata(ROUTE_AUDIENCE_METADATA, 'admin-public' satisfies RouteAudience);
}

// The operator API (ADR-022 § 5): the operator key alone, on an instance that has one; the routes
// do not exist on any other. It requires no scope: the key is the operator's whole authority there,
// and it opens nothing else. The route declarations spec lists the routes.
export function OperatorRoute(): ReturnType<typeof applyDecorators> {
  return applyDecorators(
    SetMetadata(ROUTE_AUDIENCE_METADATA, 'operator' satisfies RouteAudience),
    ApiSecurity(OPERATOR_SECURITY_SCHEME),
  );
}

// A route about the instance as a whole, not about one application: its first run, the admins who
// sign in with a password, what only whoever runs the instance may decide. On an operated instance
// the people who sign in manage an application, never the instance (ADR-022 § 8): the route does
// not exist there, whatever is presented. It is declared beside the route's audience, which says
// who calls it on a self-hosted instance; the route declarations spec lists these routes.
export function InstanceLevel(): ReturnType<typeof applyDecorators> {
  return applyDecorators(
    SetMetadata(ROUTE_INSTANCE_LEVEL_METADATA, true),
    ApiResponse({
      status: 404,
      description: NOT_ON_OPERATED_INSTANCE_DESCRIPTION,
      content: { 'application/json': { schema: ERROR_ENVELOPE_SCHEMA } },
    }),
  );
}
