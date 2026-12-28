import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Response } from 'express';
import {
  DATA_COLLECTION_PARAM,
  DATA_COLLECTION_PATTERN,
  DATA_SCOPE_PATTERN,
  DATA_SCOPE_TEMPLATES,
  GRANTABLE_RUNTIME_SCOPES_LOCAL,
  RUNTIME_GRANT_SCOPE_PREFIX,
  RUNTIME_SCOPES,
} from './http.constants.js';
import type { RuntimeGrants } from './http.types.js';

// The collection of a data scope (`data.<collection>.read|write`, ADR-014 § 5), or undefined for any
// other scope.
export function dataScopeCollection(scope: string): string | undefined {
  return DATA_SCOPE_PATTERN.exec(scope)?.[1];
}

// A runtime scope by name: a scope of the static catalog, or a data scope by grammar.
export function isRuntimeScope(scope: string): boolean {
  return (RUNTIME_SCOPES as readonly string[]).includes(scope) || DATA_SCOPE_PATTERN.test(scope);
}

// The delegation scope an admin credential needs to give `scope` to a new API key (ADR-013 § 4).
export function runtimeGrantScope(scope: string): string {
  return `${RUNTIME_GRANT_SCOPE_PREFIX}${scope}`;
}

// The runtime scopes a set of admin scopes may delegate: one per delegation scope it carries (data
// scopes recognized by grammar), never a runtime scope carried directly (the namespaces stay apart).
// Static scopes come in catalog order, then data scopes sorted.
export function grantableRuntimeScopes(adminScopes: readonly string[]): string[] {
  const delegated = new Set(
    adminScopes
      .filter((scope) => scope.startsWith(RUNTIME_GRANT_SCOPE_PREFIX))
      .map((scope) => scope.slice(RUNTIME_GRANT_SCOPE_PREFIX.length)),
  );
  return [
    ...RUNTIME_SCOPES.filter((scope) => delegated.has(scope)),
    ...[...delegated].filter((scope) => DATA_SCOPE_PATTERN.test(scope)).toSorted(),
  ];
}

// The scope a request needs on a route: the declared one, or, for a data route, its template
// resolved from the `:collection` path parameter. Undefined (refused) when the parameter is not a
// collection key: an unknown collection answers like a missing scope.
export function resolveRouteScope(
  declared: string,
  params: Readonly<Record<string, unknown>>,
): string | undefined {
  const access = (Object.keys(DATA_SCOPE_TEMPLATES) as (keyof typeof DATA_SCOPE_TEMPLATES)[]).find(
    (key) => DATA_SCOPE_TEMPLATES[key] === declared,
  );
  if (access === undefined) {
    return declared.includes('{') ? undefined : declared;
  }
  const collection = params[DATA_COLLECTION_PARAM];
  return typeof collection === 'string' && DATA_COLLECTION_PATTERN.test(collection)
    ? `data.${collection}.${access}`
    : undefined;
}

function extractRuntimeGrants(_data: unknown, context: ExecutionContext): RuntimeGrants {
  const grants = context.switchToHttp().getResponse<Response>().locals[
    GRANTABLE_RUNTIME_SCOPES_LOCAL
  ] as Partial<RuntimeGrants> | undefined;
  // Fail closed: nothing is delegable unless the guard said so.
  return {
    scopes: Array.isArray(grants?.scopes)
      ? grants.scopes.filter((scope) => typeof scope === 'string')
      : [],
    everyDataScope: grants?.everyDataScope === true,
  };
}

// Parameter decorator: what the admin credential of this request may delegate to a new API key.
export const GrantableRuntimeScopes = createParamDecorator(extractRuntimeGrants);
