import { describe, expect, it } from 'vitest';
import { ADMIN_AREAS, RUNTIME_GRANT_SCOPE_PREFIX, RUNTIME_SCOPES } from './http.constants.js';
import {
  dataScopeCollection,
  grantableRuntimeScopes,
  isRuntimeScope,
  resolveRouteScope,
  runtimeGrantScope,
} from './runtime-grants.js';

describe('runtime delegation scopes (ADR-013 § 4)', () => {
  it('maps every runtime scope to exactly one delegation scope, and back', () => {
    const grants = RUNTIME_SCOPES.map(runtimeGrantScope);
    expect(new Set(grants).size).toBe(RUNTIME_SCOPES.length);
    expect(grantableRuntimeScopes(grants)).toEqual(RUNTIME_SCOPES);
    expect(runtimeGrantScope('usage.write')).toBe('admin.api-keys.grant.usage.write');
  });

  it('keeps the namespaces apart: a runtime scope among admin scopes delegates nothing', () => {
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

describe('application data scopes (ADR-014 § 5)', () => {
  it('recognizes data scopes by grammar, and nothing that only looks like one', () => {
    for (const scope of [
      'data.project-instances.read',
      'data.a.write',
      `data.a${'b'.repeat(40)}.read`,
    ]) {
      expect(isRuntimeScope(scope), scope).toBe(true);
    }
    for (const scope of [
      'data.project-instances.admin',
      'data.Project.read',
      'data.a.b.read',
      'data..read',
      'data.1a.read',
      `data.a${'b'.repeat(41)}.read`,
      'data.a.read ',
      'data.*.read',
    ]) {
      expect(isRuntimeScope(scope), scope).toBe(false);
    }
    expect(dataScopeCollection('data.project-instances.write')).toBe('project-instances');
    expect(dataScopeCollection('projects.read')).toBeUndefined();
  });

  it('delegates a data scope only through its own delegation scope, read never implying write', () => {
    expect(
      grantableRuntimeScopes([
        'admin.api-keys.grant.data.notes.read',
        'admin.api-keys.grant.data.notes.read',
        'admin.api-keys.grant.data.notes.admin',
        'admin.api-keys.grant.data.*.write',
        'data.notes.write',
        'admin.api-keys.grant.usage.read',
      ]),
    ).toEqual(['usage.read', 'data.notes.read']);
  });

  it("resolves a data route's scope from its collection parameter, never a malformed one", () => {
    expect(resolveRouteScope('data.{collection}.read', { collection: 'notes' })).toBe(
      'data.notes.read',
    );
    expect(resolveRouteScope('data.{collection}.write', { collection: 'notes' })).toBe(
      'data.notes.write',
    );
    for (const collection of [
      undefined,
      '',
      'Notes',
      'a.b',
      'notes.read',
      '../x',
      `a${'b'.repeat(41)}`,
    ]) {
      expect(
        resolveRouteScope('data.{collection}.read', { collection }),
        String(collection),
      ).toBeUndefined();
    }
    // Static scopes are kept; any other template is refused.
    expect(resolveRouteScope('projects.read', { collection: 'x' })).toBe('projects.read');
    expect(resolveRouteScope('data.{other}.read', { other: 'x' })).toBeUndefined();
  });
});
