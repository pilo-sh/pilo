import { describe, expect, it } from 'vitest';
import { ADMIN_AREAS, RUNTIME_GRANT_SCOPE_PREFIX, RUNTIME_SCOPES } from './http.constants.js';
import { grantableRuntimeScopes, runtimeGrantScope } from './runtime-grants.js';

describe('runtime delegation scopes (ADR-013 § 4)', () => {
  it('maps every runtime scope to exactly one delegation scope, and back', () => {
    const grants = RUNTIME_SCOPES.map(runtimeGrantScope);
    expect(new Set(grants).size).toBe(RUNTIME_SCOPES.length);
    expect(grantableRuntimeScopes(grants)).toEqual(RUNTIME_SCOPES);
    expect(runtimeGrantScope('usage.write')).toBe('admin.api-keys.grant.usage.write');
  });

  it('keeps the namespaces apart: a runtime scope in an admin token delegates nothing', () => {
    expect(grantableRuntimeScopes(['usage.write', 'admin.api-keys.manage'])).toEqual([]);
    expect(grantableRuntimeScopes([`${RUNTIME_GRANT_SCOPE_PREFIX}everything`])).toEqual([]);
  });

  it('does not imply write from read', () => {
    expect(grantableRuntimeScopes([runtimeGrantScope('projects.read')])).toEqual(['projects.read']);
  });

  it('is not an admin route scope', () => {
    const routeScopes = Object.values(ADMIN_AREAS).flatMap((area) => [area.read, area.write]);
    expect(
      routeScopes.filter((scope: string) => scope.startsWith(RUNTIME_GRANT_SCOPE_PREFIX)),
    ).toEqual([]);
  });
});
