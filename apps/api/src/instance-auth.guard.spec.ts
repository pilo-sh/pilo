import 'reflect-metadata';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type {
  AuthenticateAdminKey,
  AuthenticateAdminSession,
  AuthenticatedAdmin,
  ListOwnApplications,
} from '@pilo/admins';
import type { AuthenticateApiKey } from '@pilo/api-keys';
import type { AuditLog } from '@pilo/audit';
import type { ApiConfig } from '@pilo/config';
import type { AdminApplication } from '@pilo/admins';
import {
  ROUTE_AUDIENCE_METADATA,
  ROUTE_INSTANCE_LEVEL_METADATA,
  ROUTE_SESSION_ONLY_METADATA,
  ROUTE_ADDITIONAL_SCOPES_METADATA,
  ROUTE_SCOPE_METADATA,
} from '@pilo/http';
import { describe, expect, it, vi } from 'vitest';
import type { AdminTokenVerifier } from './admin-token-verifier.js';
import { InstanceAuthGuard } from './instance-auth.guard.js';

const ADMIN_SECRET = 'guard-test-admin-secret-0123456789abcdef';

interface RequestShape {
  method?: string;
  hostname?: string;
  headers?: Record<string, string>;
  json?: boolean;
}

// A request to a handler carrying the given route metadata, with the given bearer credential.
function contextFor(
  metadata: Record<string, unknown>,
  credential?: string,
  params: Record<string, string> = {},
  locals: Record<string, unknown> = {},
  shape: RequestShape = {},
): ExecutionContext {
  // Each context needs its own handler: route metadata is defined on it.
  // oxlint-disable-next-line consistent-function-scoping
  const handler = () => undefined;
  for (const [key, value] of Object.entries(metadata)) {
    Reflect.defineMetadata(key, value, handler);
  }
  const request = {
    method: shape.method ?? 'GET',
    hostname: shape.hostname ?? 'admin.example.test',
    originalUrl: '/v1/test',
    path: '/v1/test',
    ip: '203.0.113.1',
    params,
    header: (name: string) =>
      name === 'authorization' && credential ? `Bearer ${credential}` : shape.headers?.[name],
    is: () => (shape.json ? 'application/json' : false),
  };
  return {
    getHandler: () => handler,
    getClass: () => Object,
    switchToHttp: () => ({ getRequest: () => request, getResponse: () => ({ locals }) }),
  } as unknown as ExecutionContext;
}

const OTHER_APPLICATION = 'app_70000000000000000000000000';

// Console sessions of the test: one person per role in the default application.
const SESSIONS: Record<string, AuthenticatedAdmin> = Object.fromEntries(
  (['owner', 'admin', 'read-only'] as const).map((role) => [
    `session-${role}`,
    {
      id: `adm_${role}`,
      email: `${role}@example.test`,
      name: role,
      sessionId: `ads_${role}`,
      sessionExpiresAt: new Date('2100-01-01T00:00:00.000Z'),
      csrfToken: `csrf-${role}`,
    },
  ]),
);

const withSession = (session: string, shape: RequestShape = {}): RequestShape => ({
  ...shape,
  headers: { cookie: `theme=dark; __Host-platform-console=${session}`, ...shape.headers },
});

function guard(
  adminSecret: string | null = ADMIN_SECRET,
  consoleHost?: string,
  operatorApiKey?: string,
) {
  const apiKeys = {
    execute: vi.fn(async (secret: string) =>
      secret === 'sk_valid'
        ? {
            apiKey: { id: 'key_1', allows: (scope: string) => scope === 'usage.write' },
            applicationId: 'app_00000000000000000000000000',
          }
        : secret === 'sk_notes'
          ? {
              apiKey: { id: 'key_2', allows: (scope: string) => scope === 'data.notes.read' },
              applicationId: 'app_70000000000000000000000000',
            }
          : undefined,
    ),
  };
  const audit = { record: vi.fn(async (_event: unknown) => undefined) };
  // One admin key of the default application, created by an admin whose role there the test sets
  // (ADMIN_KEY_ROLE): null once they hold none, which the use case answers as an unknown key.
  const adminKeys = {
    role: 'admin' as AdminApplication['role'] | null,
    scopes: ['admin.catalog.read', 'admin.catalog.write', 'admin.billing.configure'],
    execute: vi.fn(
      async (_input: { secret: string; applicationId?: string }) => undefined as unknown,
    ),
  };
  adminKeys.execute.mockImplementation(async ({ secret, applicationId }) => {
    if (
      secret !== 'pak_valid' ||
      adminKeys.role === null ||
      (applicationId !== undefined && applicationId !== 'app_00000000000000000000000000')
    ) {
      return null;
    }
    const scopes = adminKeys.scopes;
    return {
      adminKey: {
        toState: () => ({ id: 'adk_1', prefix: 'pak_valid', createdBy: 'adm_creator', scopes }),
        scopesWithin: (allowed: readonly string[]) =>
          scopes.filter((scope) => allowed.includes(scope)),
      },
      applicationId: 'app_00000000000000000000000000',
      createdBy: 'adm_creator',
      creatorRole: adminKeys.role,
    };
  });
  const adminTokens = {
    verify: vi.fn(async (token: string) =>
      token === 'admin-token'
        ? {
            shape: 'delegated',
            issuer: 'https://issuer.test',
            subject: 'usr_1',
            clientId: 'console-bff',
            actor: 'console-bff',
            audience: 'urn:test:ins_1',
            tokenId: 'tok_1',
            scopes: ['admin.billing.read'],
          }
        : token === 'delegating-token'
          ? {
              shape: 'delegated',
              issuer: 'https://issuer.test',
              subject: 'usr_1',
              clientId: 'console-bff',
              actor: 'console-bff',
              audience: 'urn:test:ins_1',
              tokenId: 'tok_2',
              scopes: [
                'admin.api-keys.manage',
                'admin.api-keys.grant.users.act',
                'admin.api-keys.grant.data.notes.read',
                'data.notes.write',
              ],
            }
          : undefined,
    ),
  };
  const sessions = { execute: vi.fn(async (token: string) => SESSIONS[token] ?? null) };
  // Each admin administers the default application with their role; the owner also administers
  // another application, read only there (#326).
  const ownApplications = {
    execute: vi.fn(async (adminId: string) => {
      const role = adminId.replace(/^adm_/, '') as AdminApplication['role'];
      return [
        { id: 'app_00000000000000000000000000', slug: 'default', name: 'D', role, isDefault: true },
        ...(role === 'owner'
          ? [
              {
                id: OTHER_APPLICATION,
                slug: 'other',
                name: 'O',
                role: 'read-only' as const,
                isDefault: false,
              },
            ]
          : []),
      ];
    }),
  };
  return {
    apiKeys,
    adminKeys,
    adminTokens,
    audit,
    sessions,
    guard: new InstanceAuthGuard(
      new Reflector(),
      apiKeys as unknown as AuthenticateApiKey,
      adminKeys as unknown as AuthenticateAdminKey,
      adminTokens as unknown as AdminTokenVerifier,
      sessions as unknown as AuthenticateAdminSession,
      ownApplications as unknown as ListOwnApplications,
      audit as unknown as AuditLog,
      {
        instanceMode: operatorApiKey === undefined ? 'self-hosted' : 'operated',
        adminSecret: adminSecret ?? undefined,
        consoleHost,
        operatorApiKey,
      } as ApiConfig,
    ),
  };
}

const OPERATOR_KEY = 'operator-key-0123456789-0123456789-ab';
const operator = { [ROUTE_AUDIENCE_METADATA]: 'operator' };

const admin = (scope?: string) => ({
  [ROUTE_AUDIENCE_METADATA]: 'admin',
  ...(scope ? { [ROUTE_SCOPE_METADATA]: scope } : {}),
});
// A token the console's backend acts with, holding these scopes.
const consoleToken = (scopes: string[]) => ({
  shape: 'delegated',
  issuer: 'https://issuer.test',
  subject: 'usr_1',
  clientId: 'console-bff',
  actor: 'console-bff',
  audience: 'urn:test:ins_1',
  tokenId: 'tok_3',
  scopes,
});
const runtime = (scope?: string) => ({
  [ROUTE_AUDIENCE_METADATA]: 'runtime',
  ...(scope ? { [ROUTE_SCOPE_METADATA]: scope } : {}),
});

describe('InstanceAuthGuard (ADR-013 §§ 1, 7)', () => {
  it('refuses a route that declares no audience, whatever the credential', async () => {
    const { guard: instance, apiKeys, adminTokens } = guard();
    for (const credential of [undefined, 'sk_valid', 'admin-token', ADMIN_SECRET]) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(instance.canActivate(contextFor({}, credential))).rejects.toMatchObject({
        status: 403,
        code: 'FORBIDDEN',
      });
    }
    expect(apiKeys.execute).not.toHaveBeenCalled();
    expect(adminTokens.verify).not.toHaveBeenCalled();
  });

  it('refuses an admin route without a declared scope, even to the admin secret', async () => {
    const { guard: instance } = guard();
    for (const credential of ['admin-token', ADMIN_SECRET]) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(instance.canActivate(contextFor(admin(), credential))).rejects.toMatchObject({
        status: 403,
      });
    }
  });

  it('keeps the audiences apart', async () => {
    const { guard: instance } = guard();
    await expect(
      instance.canActivate(contextFor(admin('admin.billing.read'), 'sk_valid')),
    ).rejects.toMatchObject({ status: 401 });
    for (const credential of ['admin-token', ADMIN_SECRET]) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(
        instance.canActivate(contextFor(runtime('usage.write'), credential)),
      ).rejects.toMatchObject({
        status: 401,
      });
    }
    await expect(
      instance.canActivate(contextFor(runtime('usage.write'), 'sk_valid')),
    ).resolves.toBe(true);
  });

  it('authorizes an API key on its scopes only, and refuses a runtime route without scope', async () => {
    const { guard: instance } = guard();
    await expect(
      instance.canActivate(contextFor(runtime('users.act'), 'sk_valid')),
    ).rejects.toMatchObject({ status: 403, code: 'INSUFFICIENT_SCOPE' });
    await expect(instance.canActivate(contextFor(runtime(), 'sk_valid'))).rejects.toMatchObject({
      status: 403,
    });
  });

  it('authorizes an admin token on its scope only, and audits a refusal once', async () => {
    const { guard: instance, audit } = guard();
    await expect(
      instance.canActivate(contextFor(admin('admin.billing.read'), 'admin-token')),
    ).resolves.toBe(true);
    await expect(
      instance.canActivate(contextFor(admin('admin.billing.configure'), 'admin-token')),
    ).rejects.toMatchObject({ status: 403, code: 'INSUFFICIENT_SCOPE' });
    expect(audit.record).toHaveBeenCalledTimes(1);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'admin.access_denied',
        result: 'failure',
        status: 403,
        requiredScope: 'admin.billing.configure',
        actor: expect.objectContaining({
          credential: 'admin_token',
          subject: 'usr_1',
          tokenId: 'tok_1',
        }),
      }),
    );
  });

  it('requires every scope of a route that acts in a second area, and audits the missing one', async () => {
    const { guard: instance, audit, adminTokens } = guard();
    const importing = {
      ...admin('admin.billing.configure'),
      [ROUTE_ADDITIONAL_SCOPES_METADATA]: ['admin.catalog.write'],
    };
    // Billing alone: refused, and the scope it lacks is the one recorded.
    adminTokens.verify.mockResolvedValueOnce(consoleToken(['admin.billing.configure']));
    await expect(instance.canActivate(contextFor(importing, 'billing-only'))).rejects.toMatchObject(
      { status: 403, code: 'INSUFFICIENT_SCOPE' },
    );
    expect(audit.record).toHaveBeenLastCalledWith(
      expect.objectContaining({ requiredScope: 'admin.catalog.write' }),
    );
    // The catalog alone: refused on the route's own scope.
    adminTokens.verify.mockResolvedValueOnce(consoleToken(['admin.catalog.write']));
    await expect(instance.canActivate(contextFor(importing, 'catalog-only'))).rejects.toMatchObject(
      { status: 403, code: 'INSUFFICIENT_SCOPE' },
    );
    expect(audit.record).toHaveBeenLastCalledWith(
      expect.objectContaining({ requiredScope: 'admin.billing.configure' }),
    );
    // Reading both is not writing both.
    adminTokens.verify.mockResolvedValueOnce(
      consoleToken(['admin.billing.configure', 'admin.catalog.read']),
    );
    await expect(instance.canActivate(contextFor(importing, 'half'))).rejects.toMatchObject({
      status: 403,
    });
    adminTokens.verify.mockResolvedValueOnce(
      consoleToken(['admin.catalog.write', 'admin.billing.configure']),
    );
    await expect(instance.canActivate(contextFor(importing, 'both'))).resolves.toBe(true);
    expect(audit.record).toHaveBeenCalledTimes(3);
    // The transitional admin secret holds every admin scope.
    await expect(instance.canActivate(contextFor(importing, ADMIN_SECRET))).resolves.toBe(true);
  });

  it('answers a refusal even when the audit cannot record it', async () => {
    const { guard: instance, audit } = guard();
    audit.record.mockRejectedValue(new Error('database down'));
    await expect(
      instance.canActivate(contextFor(admin('admin.billing.configure'), 'admin-token')),
    ).rejects.toMatchObject({ status: 403 });
  });

  it('accepts no admin secret when none is configured', async () => {
    const { guard: instance } = guard(null);
    await expect(
      instance.canActivate(contextFor(admin('admin.billing.read'), ADMIN_SECRET)),
    ).rejects.toMatchObject({ status: 401 });
  });
});

const dataRoute = (access: 'read' | 'write') => runtime(`data.{collection}.${access}`);

describe('InstanceAuthGuard: application data authority (ADR-014 § 5)', () => {
  it("requires the scope of the path's collection, and never another collection's", async () => {
    const { guard: instance } = guard();
    const locals: Record<string, unknown> = {};
    await expect(
      instance.canActivate(
        contextFor(dataRoute('read'), 'sk_notes', { collection: 'notes' }, locals),
      ),
    ).resolves.toBe(true);
    // The route then runs for the key's application.
    expect(locals).toMatchObject({
      apiKeyId: 'key_2',
      applicationId: 'app_70000000000000000000000000',
    });
    for (const [access, collection] of [
      ['write', 'notes'],
      ['read', 'other'],
      ['read', 'Notes'],
      ['read', 'notes.read'],
    ] as const) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(
        instance.canActivate(contextFor(dataRoute(access), 'sk_notes', { collection })),
        `${access} ${collection}`,
      ).rejects.toMatchObject({ status: 403, code: 'INSUFFICIENT_SCOPE' });
    }
    // A template without its parameter, or an unknown template, is refused.
    await expect(
      instance.canActivate(contextFor(dataRoute('read'), 'sk_notes')),
    ).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      instance.canActivate(
        contextFor(runtime('data.{other}.read'), 'sk_notes', { other: 'notes' }),
      ),
    ).rejects.toMatchObject({ status: 403 });
  });

  it('tells key creation what the admin credential may delegate', async () => {
    const { guard: instance } = guard();
    const delegated: Record<string, unknown> = {};
    await instance.canActivate(
      contextFor(admin('admin.api-keys.manage'), 'delegating-token', {}, delegated),
    );
    // Data scopes by their delegation scope only: a runtime scope in the token delegates nothing.
    expect(delegated['grantableRuntimeScopes']).toEqual({
      scopes: ['users.act', 'data.notes.read'],
      everyDataScope: false,
    });
    const secret: Record<string, unknown> = {};
    await instance.canActivate(
      contextFor(admin('admin.api-keys.manage'), ADMIN_SECRET, {}, secret),
    );
    expect(secret['grantableRuntimeScopes']).toMatchObject({ everyDataScope: true });
  });
});

describe('InstanceAuthGuard with console sessions (ADR-015 § 4)', () => {
  const adminSession = { [ROUTE_AUDIENCE_METADATA]: 'admin-session' };
  const adminPublic = { [ROUTE_AUDIENCE_METADATA]: 'admin-public' };

  it('serves an admin route to a session whose role holds its scope', async () => {
    const { guard: instance } = guard(null);
    const locals: Record<string, unknown> = {};
    await expect(
      instance.canActivate(
        contextFor(
          admin('admin.catalog.read'),
          undefined,
          {},
          locals,
          withSession('session-read-only'),
        ),
      ),
    ).resolves.toBe(true);
    // The person, without a role: theirs is the membership's, read for each request.
    expect(locals['adminAccount']).toEqual(SESSIONS['session-read-only']);
    // A read-only admin delegates nothing to a new API key.
    expect(locals['grantableRuntimeScopes']).toEqual({ scopes: [], everyDataScope: false });
  });

  it('requires every scope of a route that acts in a second area from a session too', async () => {
    const { guard: instance, audit } = guard(null);
    const importing = {
      ...admin('admin.billing.configure'),
      [ROUTE_ADDITIONAL_SCOPES_METADATA]: ['admin.catalog.write'],
    };
    const post = (session: string) =>
      instance.canActivate(
        contextFor(
          importing,
          undefined,
          {},
          {},
          withSession(`session-${session}`, {
            method: 'POST',
            headers: { 'x-csrf-token': `csrf-${session}` },
          }),
        ),
      );
    await expect(post('admin')).resolves.toBe(true);
    await expect(post('owner')).resolves.toBe(true);
    await expect(post('read-only')).rejects.toMatchObject({
      status: 403,
      code: 'INSUFFICIENT_SCOPE',
    });
    expect(audit.record).toHaveBeenCalledTimes(1);
  });

  it('lets owners and admins delegate every runtime scope, never a data scope', async () => {
    const { guard: instance } = guard(null);
    for (const role of ['owner', 'admin']) {
      const locals: Record<string, unknown> = {};
      // oxlint-disable-next-line no-await-in-loop
      await instance.canActivate(
        contextFor(
          admin('admin.api-keys.manage'),
          undefined,
          {},
          locals,
          withSession(`session-${role}`, {
            method: 'POST',
            headers: { 'x-csrf-token': `csrf-${role}` },
          }),
        ),
      );
      expect(locals['grantableRuntimeScopes']).toMatchObject({
        scopes: expect.arrayContaining(['users.act', 'usage.write', 'billing.manage']),
        everyDataScope: false,
      });
    }
  });

  it('refuses a read-only session writing, and records it', async () => {
    const { guard: instance, audit } = guard(null);
    await expect(
      instance.canActivate(
        contextFor(
          admin('admin.catalog.write'),
          undefined,
          {},
          {},
          withSession('session-read-only', {
            method: 'POST',
            headers: { 'x-csrf-token': 'csrf-read-only' },
          }),
        ),
      ),
    ).rejects.toMatchObject({ status: 403, code: 'INSUFFICIENT_SCOPE' });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'admin.access_denied',
        actor: { credential: 'admin_session', subject: 'adm_read-only', tokenId: 'ads_read-only' },
        requiredScope: 'admin.catalog.write',
      }),
    );
  });

  it('lets owners alone manage the instance admins', async () => {
    const { guard: instance } = guard(null);
    const manage = (role: string) =>
      instance.canActivate(
        contextFor(
          admin('admin.admins.manage'),
          undefined,
          {},
          {},
          withSession(`session-${role}`, {
            method: 'POST',
            headers: { 'x-csrf-token': `csrf-${role}` },
          }),
        ),
      );
    await expect(manage('owner')).resolves.toBe(true);
    await expect(manage('admin')).rejects.toMatchObject({
      status: 403,
      code: 'INSUFFICIENT_SCOPE',
    });
    await expect(manage('read-only')).rejects.toMatchObject({ status: 403 });
    // Every role lists them.
    for (const role of ['owner', 'admin', 'read-only']) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(
        instance.canActivate(
          contextFor(admin('admin.admins.read'), undefined, {}, {}, withSession(`session-${role}`)),
        ),
      ).resolves.toBe(true);
    }
  });

  it("acts for the application the console names, with the person's role there (#326)", async () => {
    const { guard: instance } = guard(null);
    const request = (scope: string, method: string, application?: string) => {
      const locals: Record<string, unknown> = {};
      const headers: Record<string, string> = { 'x-csrf-token': 'csrf-owner' };
      if (application) {
        headers['x-pilo-application'] = application;
      }
      return {
        locals,
        allowed: instance.canActivate(
          contextFor(
            admin(scope),
            undefined,
            {},
            locals,
            withSession('session-owner', { method, headers }),
          ),
        ),
      };
    };
    // Without a name, the default application, where the person is owner.
    const fallback = request('admin.admins.manage', 'POST');
    await expect(fallback.allowed).resolves.toBe(true);
    expect(fallback.locals).toMatchObject({ applicationId: 'app_00000000000000000000000000' });
    // In the other application the person is read only: reads pass, writes do not.
    const read = request('admin.admins.read', 'GET', OTHER_APPLICATION);
    await expect(read.allowed).resolves.toBe(true);
    expect(read.locals).toMatchObject({ applicationId: OTHER_APPLICATION });
    await expect(
      request('admin.admins.manage', 'POST', OTHER_APPLICATION).allowed,
    ).rejects.toMatchObject({ status: 403 });
    // An application the person does not administer does not exist for them.
    await expect(
      request('admin.admins.read', 'GET', 'app_80000000000000000000000000').allowed,
    ).rejects.toMatchObject({ status: 404 });
  });

  it('refuses an admin route without a declared scope to every role', async () => {
    const { guard: instance } = guard(null);
    await expect(
      instance.canActivate(contextFor(admin(), undefined, {}, {}, withSession('session-owner'))),
    ).rejects.toMatchObject({ status: 403, code: 'INSUFFICIENT_SCOPE' });
  });

  it('refuses an unknown, ended or missing session', async () => {
    const { guard: instance } = guard(null);
    for (const shape of [withSession('session-unknown'), {}, { headers: { cookie: 'other=1' } }]) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(
        instance.canActivate(contextFor(admin('admin.catalog.read'), undefined, {}, {}, shape)),
      ).rejects.toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
    }
  });

  it('requires the session CSRF token on every unsafe method', async () => {
    const { guard: instance } = guard(null);
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      for (const headers of [
        {},
        { 'x-csrf-token': 'csrf-admin' },
        { 'x-csrf-token': '' },
      ] as Record<string, string>[]) {
        // oxlint-disable-next-line no-await-in-loop
        await expect(
          instance.canActivate(
            contextFor(
              admin('admin.catalog.write'),
              undefined,
              {},
              {},
              withSession('session-owner', { method, headers }),
            ),
          ),
        ).rejects.toMatchObject({ status: 403, code: 'CSRF_TOKEN_INVALID' });
      }
    }
    await expect(
      instance.canActivate(
        contextFor(
          adminSession,
          undefined,
          {},
          {},
          withSession('session-owner', {
            method: 'DELETE',
            headers: { 'x-csrf-token': 'csrf-owner' },
          }),
        ),
      ),
    ).resolves.toBe(true);
  });

  it('serves a session route to any signed-in admin, never to an admin token or the secret', async () => {
    const { guard: instance } = guard();
    await expect(
      instance.canActivate(
        contextFor(adminSession, undefined, {}, {}, withSession('session-read-only')),
      ),
    ).resolves.toBe(true);
    for (const credential of [ADMIN_SECRET, 'admin-token']) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(
        instance.canActivate(contextFor(adminSession, credential)),
      ).rejects.toMatchObject({
        status: 401,
      });
    }
  });

  it('answers the console routes on the console host only, when it is set', async () => {
    const { guard: instance, sessions } = guard(ADMIN_SECRET, 'admin.example.test');
    const elsewhere = { hostname: 'api.example.test', json: true };
    for (const [metadata, credential] of [
      [admin('admin.catalog.read'), ADMIN_SECRET],
      [adminSession, undefined],
      [adminPublic, undefined],
    ] as const) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(
        instance.canActivate(
          contextFor(metadata, credential, {}, {}, withSession('session-owner', elsewhere)),
        ),
      ).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
    }
    expect(sessions.execute).not.toHaveBeenCalled();
    await expect(
      instance.canActivate(contextFor(admin('admin.catalog.read'), ADMIN_SECRET)),
    ).resolves.toBe(true);
    // The runtime API is not the console's: it answers on any host.
    await expect(
      instance.canActivate(
        contextFor(runtime('usage.write'), 'sk_valid', {}, {}, { hostname: 'api.example.test' }),
      ),
    ).resolves.toBe(true);
  });

  it('accepts only JSON on the sign-in and first-run routes', async () => {
    const { guard: instance } = guard(null);
    await expect(
      instance.canActivate(contextFor(adminPublic, undefined, {}, {}, { method: 'POST' })),
    ).rejects.toMatchObject({ status: 415, code: 'UNSUPPORTED_MEDIA_TYPE' });
    await expect(
      instance.canActivate(
        contextFor(adminPublic, undefined, {}, {}, { method: 'POST', json: true }),
      ),
    ).resolves.toBe(true);
    await expect(instance.canActivate(contextFor(adminPublic))).resolves.toBe(true);
  });
});

describe('InstanceAuthGuard: the operator API (ADR-022 § 5)', () => {
  it('does not exist on an instance without an operator key, whatever is presented', async () => {
    const { guard: instance, apiKeys, adminTokens, sessions } = guard();
    for (const credential of [undefined, OPERATOR_KEY, ADMIN_SECRET, 'admin-token', 'sk_valid']) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(instance.canActivate(contextFor(operator, credential))).rejects.toMatchObject({
        status: 404,
        code: 'NOT_FOUND',
      });
    }
    await expect(
      instance.canActivate(contextFor(operator, undefined, {}, {}, withSession('session-owner'))),
    ).rejects.toMatchObject({ status: 404 });
    expect(apiKeys.execute).not.toHaveBeenCalled();
    expect(adminTokens.verify).not.toHaveBeenCalled();
    expect(sessions.execute).not.toHaveBeenCalled();
  });

  it('opens to the operator key alone, on any host', async () => {
    const {
      guard: instance,
      apiKeys,
      adminTokens,
      sessions,
    } = guard(ADMIN_SECRET, 'admin.example.test', OPERATOR_KEY);
    const locals: Record<string, unknown> = {};
    await expect(
      instance.canActivate(
        contextFor(operator, OPERATOR_KEY, {}, locals, { hostname: 'api.example.test' }),
      ),
    ).resolves.toBe(true);
    // It names no application and no admin: the operator acts on the one each route names.
    expect(locals).toEqual({});
    for (const credential of [
      undefined,
      `${OPERATOR_KEY}x`,
      OPERATOR_KEY.slice(0, -1),
      ADMIN_SECRET,
      'admin-token',
      'sk_valid',
    ]) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(instance.canActivate(contextFor(operator, credential))).rejects.toMatchObject({
        status: 401,
        code: 'UNAUTHENTICATED',
      });
    }
    // A console session, with its CSRF token, is no operator credential.
    await expect(
      instance.canActivate(
        contextFor(
          operator,
          undefined,
          {},
          {},
          withSession('session-owner', {
            method: 'POST',
            headers: { 'x-csrf-token': 'csrf-owner' },
          }),
        ),
      ),
    ).rejects.toMatchObject({ status: 401 });
    expect(apiKeys.execute).not.toHaveBeenCalled();
    expect(adminTokens.verify).not.toHaveBeenCalled();
    expect(sessions.execute).not.toHaveBeenCalled();
  });

  it('opens nothing of the admin or runtime APIs to the operator key', async () => {
    const { guard: instance } = guard(ADMIN_SECRET, undefined, OPERATOR_KEY);
    for (const metadata of [
      admin('admin.billing.read'),
      admin('admin.admins.manage'),
      { [ROUTE_AUDIENCE_METADATA]: 'admin-session' },
      runtime('usage.write'),
    ]) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(instance.canActivate(contextFor(metadata, OPERATOR_KEY))).rejects.toMatchObject({
        status: 401,
        code: 'UNAUTHENTICATED',
      });
    }
    // Still default deny: a route without an audience takes no credential.
    await expect(instance.canActivate(contextFor({}, OPERATOR_KEY))).rejects.toMatchObject({
      status: 403,
    });
  });
});

const instanceLevel = (metadata: Record<string, unknown>) => ({
  ...metadata,
  [ROUTE_INSTANCE_LEVEL_METADATA]: true,
});

describe('InstanceAuthGuard: instance-level routes (ADR-022 § 8)', () => {
  // One of each audience the console uses: the first run, a password change, managing admins.
  const routes = [
    instanceLevel({ [ROUTE_AUDIENCE_METADATA]: 'admin-public' }),
    instanceLevel({ [ROUTE_AUDIENCE_METADATA]: 'admin-session' }),
    instanceLevel(admin('admin.admins.manage')),
  ];
  const ownerSession = withSession('session-owner', {
    method: 'POST',
    json: true,
    headers: { 'x-csrf-token': 'csrf-owner' },
  });

  it('do not exist on an operated instance, whatever is presented', async () => {
    const {
      guard: instance,
      apiKeys,
      adminTokens,
      sessions,
    } = guard(ADMIN_SECRET, undefined, OPERATOR_KEY);
    for (const route of routes) {
      for (const credential of [undefined, OPERATOR_KEY, ADMIN_SECRET, 'admin-token', 'sk_valid']) {
        // oxlint-disable-next-line no-await-in-loop
        await expect(instance.canActivate(contextFor(route, credential))).rejects.toMatchObject({
          status: 404,
          code: 'NOT_ON_OPERATED_INSTANCE',
        });
      }
      // oxlint-disable-next-line no-await-in-loop
      await expect(
        instance.canActivate(contextFor(route, undefined, {}, {}, ownerSession)),
      ).rejects.toMatchObject({ status: 404, code: 'NOT_ON_OPERATED_INSTANCE' });
    }
    // Refused before any credential is looked at.
    expect(apiKeys.execute).not.toHaveBeenCalled();
    expect(adminTokens.verify).not.toHaveBeenCalled();
    expect(sessions.execute).not.toHaveBeenCalled();
  });

  it('are served as their audience says on a self-hosted instance', async () => {
    const { guard: instance } = guard();
    for (const route of routes) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(
        instance.canActivate(contextFor(route, undefined, {}, {}, ownerSession)),
      ).resolves.toBe(true);
    }
    // And refused as their audience says: the marker opens nothing.
    await expect(instance.canActivate(contextFor(routes[1]!))).rejects.toMatchObject({
      status: 401,
    });
    await expect(
      instance.canActivate(
        contextFor(
          routes[2]!,
          undefined,
          {},
          {},
          withSession('session-read-only', {
            method: 'POST',
            headers: { 'x-csrf-token': 'csrf-read-only' },
          }),
        ),
      ),
    ).rejects.toMatchObject({ status: 403 });
  });

  it('leave every other route of an operated instance as it is', async () => {
    const { guard: instance } = guard(ADMIN_SECRET, undefined, OPERATOR_KEY);
    await expect(
      instance.canActivate(
        contextFor(admin('admin.admins.read'), undefined, {}, {}, withSession('session-owner')),
      ),
    ).resolves.toBe(true);
    await expect(
      instance.canActivate(
        contextFor(
          { [ROUTE_AUDIENCE_METADATA]: 'admin-session' },
          undefined,
          {},
          {},
          withSession('session-owner'),
        ),
      ),
    ).resolves.toBe(true);
  });
});

const withApplication = (applicationId: string): RequestShape => ({
  headers: { 'x-pilo-application': applicationId },
});

describe('InstanceAuthGuard: admin API keys (ADR-024)', () => {
  it("opens an admin route holding the route's scope, for the key's application", async () => {
    const { guard: instance } = guard();
    const locals: Record<string, unknown> = {};
    await expect(
      instance.canActivate(contextFor(admin('admin.catalog.write'), 'pak_valid', {}, locals)),
    ).resolves.toBe(true);
    expect(locals).toMatchObject({
      applicationId: 'app_00000000000000000000000000',
      adminKey: { id: 'adk_1', prefix: 'pak_valid', createdBy: 'adm_creator' },
      adminScopes: ['admin.catalog.read', 'admin.catalog.write', 'admin.billing.configure'],
      // A key delegates nothing to a new runtime key.
      grantableRuntimeScopes: { scopes: [], everyDataScope: false },
    });
  });

  it('refuses a scope the key lacks, and records who: the key and its creator', async () => {
    const { guard: instance, audit } = guard();
    await expect(
      instance.canActivate(contextFor(admin('admin.organizations.read'), 'pak_valid')),
    ).rejects.toMatchObject({ status: 403, code: 'INSUFFICIENT_SCOPE' });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'admin.access_denied',
        requiredScope: 'admin.organizations.read',
        applicationId: 'app_00000000000000000000000000',
        actor: {
          credential: 'admin_key',
          subject: 'adm_creator',
          actor: 'pak_valid',
          tokenId: 'adk_1',
        },
      }),
    );
  });

  it("narrows the key to its creator's role now: demoted, then without any role", async () => {
    const { guard: instance, adminKeys } = guard();
    adminKeys.role = 'read-only';
    await expect(
      instance.canActivate(contextFor(admin('admin.catalog.read'), 'pak_valid')),
    ).resolves.toBe(true);
    await expect(
      instance.canActivate(contextFor(admin('admin.catalog.write'), 'pak_valid')),
    ).rejects.toMatchObject({ status: 403, code: 'INSUFFICIENT_SCOPE' });
    adminKeys.role = null;
    await expect(
      instance.canActivate(contextFor(admin('admin.catalog.read'), 'pak_valid')),
    ).rejects.toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
  });

  it('answers a request naming another application like an unknown key', async () => {
    const { guard: instance, adminKeys } = guard();
    const route = admin('admin.catalog.read');
    await expect(
      instance.canActivate(
        contextFor(route, 'pak_valid', {}, {}, withApplication(OTHER_APPLICATION)),
      ),
    ).rejects.toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
    expect(adminKeys.execute).toHaveBeenLastCalledWith({
      secret: 'pak_valid',
      applicationId: OTHER_APPLICATION,
    });
    await expect(instance.canActivate(contextFor(route, 'pak_unknown'))).rejects.toMatchObject({
      status: 401,
      code: 'UNAUTHENTICATED',
    });
    await expect(
      instance.canActivate(
        contextFor(route, 'pak_valid', {}, {}, withApplication('app_00000000000000000000000000')),
      ),
    ).resolves.toBe(true);
  });

  it('refuses the deny-list whatever the key holds, and records it', async () => {
    const { guard: instance, adminKeys, audit } = guard();
    // Even a key that holds them (a row changed by hand) and an owner as its creator.
    adminKeys.role = 'owner';
    adminKeys.scopes = [
      'admin.admins.read',
      'admin.admins.manage',
      'admin.admin-keys.read',
      'admin.admin-keys.manage',
      'admin.api-keys.manage',
      'admin.api-keys.read',
      'admin.webhooks.manage',
      'admin.billing.configure',
    ];
    const refused = [
      admin('admin.admins.read'),
      admin('admin.admins.manage'),
      admin('admin.admin-keys.read'),
      admin('admin.api-keys.manage'),
      // A route acting in a refused area beside its own.
      {
        ...admin('admin.billing.configure'),
        [ROUTE_ADDITIONAL_SCOPES_METADATA]: ['admin.api-keys.manage'],
      },
      // About the instance as a whole, on a self-hosted instance.
      { ...admin('admin.webhooks.manage'), [ROUTE_INSTANCE_LEVEL_METADATA]: true },
    ];
    for (const route of refused) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(instance.canActivate(contextFor(route, 'pak_valid'))).rejects.toMatchObject({
        status: 403,
        code: 'ADMIN_KEY_NOT_ALLOWED',
      });
    }
    expect(audit.record).toHaveBeenCalledTimes(refused.length);
    // Listing the runtime API keys shows no secret: open.
    await expect(
      instance.canActivate(contextFor(admin('admin.api-keys.read'), 'pak_valid')),
    ).resolves.toBe(true);
  });

  it('reads no bearer credential on a route a console session alone opens', async () => {
    const { guard: instance, adminKeys, adminTokens } = guard();
    const sessionOnly = {
      ...admin('admin.admin-keys.manage'),
      [ROUTE_SESSION_ONLY_METADATA]: true,
    };
    for (const credential of ['pak_valid', ADMIN_SECRET, 'admin-token']) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(
        instance.canActivate(contextFor(sessionOnly, credential, {}, {}, { method: 'POST' })),
      ).rejects.toMatchObject({ status: 401 });
    }
    expect(adminKeys.execute).not.toHaveBeenCalled();
    expect(adminTokens.verify).not.toHaveBeenCalled();
    // The console session of an admin opens it, with their role's scopes.
    const locals: Record<string, unknown> = {};
    await expect(
      instance.canActivate(
        contextFor(
          sessionOnly,
          undefined,
          {},
          locals,
          withSession('session-admin', {
            method: 'POST',
            headers: { 'x-csrf-token': 'csrf-admin' },
          }),
        ),
      ),
    ).resolves.toBe(true);
    expect(locals.adminScopes).toContain('admin.admin-keys.manage');
    // Never a read-only admin's.
    await expect(
      instance.canActivate(
        contextFor(
          sessionOnly,
          undefined,
          {},
          {},
          withSession('session-read-only', {
            method: 'POST',
            headers: { 'x-csrf-token': 'csrf-read-only' },
          }),
        ),
      ),
    ).rejects.toMatchObject({ status: 403, code: 'INSUFFICIENT_SCOPE' });
  });

  it('never opens the runtime, operator or session routes', async () => {
    const { guard: instance } = guard(ADMIN_SECRET, undefined, OPERATOR_KEY);
    await expect(
      instance.canActivate(contextFor(runtime('usage.write'), 'pak_valid')),
    ).rejects.toMatchObject({ status: 401 });
    await expect(instance.canActivate(contextFor(operator, 'pak_valid'))).rejects.toMatchObject({
      status: 401,
    });
    await expect(
      instance.canActivate(contextFor({ [ROUTE_AUDIENCE_METADATA]: 'admin-session' }, 'pak_valid')),
    ).rejects.toMatchObject({ status: 401 });
  });
});
