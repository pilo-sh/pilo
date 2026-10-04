import { applyDecorators, SetMetadata } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import {
  ADMIN_SECURITY_SCHEME,
  API_KEY_SECURITY_SCHEME,
  ROUTE_AUDIENCE_METADATA,
} from './http.constants.js';
import type { RouteAudience } from './http.types.js';

// Declares who may call a controller or route; the apps/api guard enforces it. Undecorated
// routes are treated as runtime routes, so forgetting a decorator never opens a route.

export function AdminRoute(): ReturnType<typeof applyDecorators> {
  return applyDecorators(
    SetMetadata(ROUTE_AUDIENCE_METADATA, 'admin' satisfies RouteAudience),
    ApiBearerAuth(ADMIN_SECURITY_SCHEME),
  );
}

export function RuntimeRoute(): ReturnType<typeof applyDecorators> {
  return applyDecorators(
    SetMetadata(ROUTE_AUDIENCE_METADATA, 'runtime' satisfies RouteAudience),
    ApiBearerAuth(API_KEY_SECURITY_SCHEME),
  );
}

// Only for infrastructure routes (health checks).
export function PublicRoute(): ReturnType<typeof applyDecorators> {
  return SetMetadata(ROUTE_AUDIENCE_METADATA, 'public' satisfies RouteAudience);
}
