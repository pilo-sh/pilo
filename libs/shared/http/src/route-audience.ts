import { applyDecorators, RequestMethod, SetMetadata } from '@nestjs/common';
import { METHOD_METADATA } from '@nestjs/common/constants.js';
import { ApiBearerAuth, ApiResponse, ApiSecurity } from '@nestjs/swagger';
import {
  ADMIN_FORBIDDEN_DESCRIPTION,
  ADMIN_READ_METHODS,
  ADMIN_SCOPE_METADATA,
  ADMIN_SECURITY_SCHEME,
  API_KEY_SECURITY_SCHEME,
  ERROR_ENVELOPE_SCHEMA,
  ROUTE_AUDIENCE_METADATA,
} from './http.constants.js';
import type { AdminArea, AdminScopeName, RouteAudience } from './http.types.js';

// Declares who may call a controller or route; the apps/api guard enforces it. An undecorated
// route is refused to everyone (default deny, ADR-013 § 7), and an architecture test fails the
// build before that happens (apps/api route-declarations spec).

// An admin controller of one area (ADR-013 § 4). Each of its routes requires the area's read
// scope (GET) or write scope (other methods), unless the route declares its own with AdminScope.
// The scope is set on every route, so the guard never derives authority at request time and an
// admin route without a scope stays refused (default deny).
export function AdminRoute(area: AdminArea): ClassDecorator {
  return (target) => {
    SetMetadata(ROUTE_AUDIENCE_METADATA, 'admin' satisfies RouteAudience)(target);
    const prototype = target.prototype as Record<string, unknown>;
    for (const name of Object.getOwnPropertyNames(prototype)) {
      const handler = prototype[name];
      const method: unknown =
        typeof handler === 'function' ? Reflect.getMetadata(METHOD_METADATA, handler) : undefined;
      if (typeof handler !== 'function' || method === undefined) {
        continue;
      }
      const declared: unknown = Reflect.getMetadata(ADMIN_SCOPE_METADATA, handler);
      const scope =
        typeof declared === 'string'
          ? declared
          : ADMIN_READ_METHODS.includes(method as RequestMethod)
            ? area.read
            : area.write;
      const descriptor = Object.getOwnPropertyDescriptor(prototype, name);
      if (descriptor) {
        applyDecorators(
          SetMetadata(ADMIN_SCOPE_METADATA, scope),
          ApiSecurity(ADMIN_SECURITY_SCHEME, [scope]),
          ApiResponse({
            status: 403,
            description: ADMIN_FORBIDDEN_DESCRIPTION,
            content: { 'application/json': { schema: ERROR_ENVELOPE_SCHEMA } },
          }),
        )(prototype, name, descriptor);
      }
    }
  };
}

// The scope of one admin route when it differs from its controller's area.
export function AdminScope(scope: AdminScopeName): MethodDecorator {
  return SetMetadata(ADMIN_SCOPE_METADATA, scope);
}

export function RuntimeRoute(): ReturnType<typeof applyDecorators> {
  return applyDecorators(
    SetMetadata(ROUTE_AUDIENCE_METADATA, 'runtime' satisfies RouteAudience),
    ApiBearerAuth(API_KEY_SECURITY_SCHEME),
  );
}

// Only for routes that carry no credential by design: health checks, the API reference, provider
// webhooks (authenticated by their signature). The route declarations spec lists them.
export function PublicRoute(): ReturnType<typeof applyDecorators> {
  return SetMetadata(ROUTE_AUDIENCE_METADATA, 'public' satisfies RouteAudience);
}
