import 'reflect-metadata';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthenticateApiKey } from '@pilo-platform/api-keys';
import type { AuditLog } from '@pilo-platform/audit';
import type { ApiConfig } from '@pilo-platform/config';
import { ROUTE_SCOPE_METADATA, ROUTE_AUDIENCE_METADATA } from '@pilo-platform/http';
import { describe, expect, it, vi } from 'vitest';
import type { AdminTokenVerifier } from './admin-token-verifier.js';
import { InstanceAuthGuard } from './instance-auth.guard.js';

const ADMIN_SECRET = 'guard-test-admin-secret-0123456789abcdef';

// A request to a handler carrying the given route metadata, with the given bearer credential.
function contextFor(
  metadata: Record<string, unknown>,
  credential?: string,
  params: Record<string, string> = {},
  locals: Record<string, unknown> = {},
): ExecutionContext {
  // Each context needs its own handler: route metadata is defined on it.
  // oxlint-disable-next-line consistent-function-scoping
  const handler = () => undefined;
  for (const [key, value] of Object.entries(metadata)) {
    Reflect.defineMetadata(key, value, handler);
  }
  const request = {
    method: 'GET',
    originalUrl: '/v1/test',
    path: '/v1/test',
    ip: '203.0.113.1',
    params,
    header: (name: string) =>
      name === 'authorization' && credential ? `Bearer ${credential}` : undefined,
  };
  return {
    getHandler: () => handler,
    getClass: () => Object,
    switchToHttp: () => ({ getRequest: () => request, getResponse: () => ({ locals }) }),
  } as unknown as ExecutionContext;
}

function guard(adminSecret: string | null = ADMIN_SECRET) {
  const apiKeys = {
    execute: vi.fn(async (secret: string) =>
      secret === 'sk_valid'
        ? { id: 'key_1', allows: (scope: string) => scope === 'usage.write' }
        : secret === 'sk_notes'
          ? { id: 'key_2', allows: (scope: string) => scope === 'data.notes.read' }
          : undefined,
    ),
  };
  const audit = { record: vi.fn(async (_event: unknown) => undefined) };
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
  return {
    apiKeys,
    adminTokens,
    audit,
    guard: new InstanceAuthGuard(
      new Reflector(),
      apiKeys as unknown as AuthenticateApiKey,
      adminTokens as unknown as AdminTokenVerifier,
      audit as unknown as AuditLog,
      { adminSecret: adminSecret ?? undefined } as ApiConfig,
    ),
  };
}

const admin = (scope?: string) => ({
  [ROUTE_AUDIENCE_METADATA]: 'admin',
  ...(scope ? { [ROUTE_SCOPE_METADATA]: scope } : {}),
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
    expect(locals).toMatchObject({ apiKeyId: 'key_2' });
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
