import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Response } from 'express';
import {
  GRANTABLE_RUNTIME_SCOPES_LOCAL,
  RUNTIME_GRANT_SCOPE_PREFIX,
  RUNTIME_SCOPES,
} from './http.constants.js';
import type { RuntimeScopeName } from './http.types.js';

// The delegation scope an admin token needs to give `scope` to a new API key (ADR-013 § 4).
export function runtimeGrantScope(scope: RuntimeScopeName): string {
  return `${RUNTIME_GRANT_SCOPE_PREFIX}${scope}`;
}

// The runtime scopes a set of admin scopes may delegate: one per delegation scope it carries, never
// a runtime scope carried directly (the namespaces stay apart).
export function grantableRuntimeScopes(adminScopes: readonly string[]): RuntimeScopeName[] {
  return RUNTIME_SCOPES.filter((scope) => adminScopes.includes(runtimeGrantScope(scope)));
}

function extractGrantableRuntimeScopes(_data: unknown, context: ExecutionContext): string[] {
  const scopes: unknown = context.switchToHttp().getResponse<Response>().locals[
    GRANTABLE_RUNTIME_SCOPES_LOCAL
  ];
  // Fail closed: nothing is delegable unless the guard said so.
  return Array.isArray(scopes) ? scopes.filter((scope) => typeof scope === 'string') : [];
}

// Parameter decorator: the runtime scopes the admin credential of this request may delegate.
export const GrantableRuntimeScopes = createParamDecorator(extractGrantableRuntimeScopes);
