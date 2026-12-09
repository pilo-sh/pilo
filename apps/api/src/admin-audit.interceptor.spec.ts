import 'reflect-metadata';
import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuditLog } from '@pilo/audit';
import { HttpError, ROUTE_AUDIENCE_METADATA, ROUTE_SCOPE_METADATA } from '@pilo/http';
import { firstValueFrom, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AdminAuditInterceptor } from './admin-audit.interceptor.js';

function adminContext(): ExecutionContext {
  // Each context needs its own handler: route metadata is defined on it.
  // oxlint-disable-next-line consistent-function-scoping
  const handler = () => undefined;
  Reflect.defineMetadata(ROUTE_AUDIENCE_METADATA, 'admin', handler);
  Reflect.defineMetadata(ROUTE_SCOPE_METADATA, 'admin.billing.read', handler);
  const request = {
    method: 'GET',
    path: '/v1/admin/billing/settings',
    originalUrl: '/v1/admin/billing/settings',
  };
  return {
    getHandler: () => handler,
    getClass: () => Object,
    switchToHttp: () => ({ getRequest: () => request, getResponse: () => ({ locals: {} }) }),
  } as unknown as ExecutionContext;
}

const handled = (value: unknown): CallHandler => ({ handle: () => of(value) });

describe('AdminAuditInterceptor (ADR-013 § 10)', () => {
  it('records the operation and answers', async () => {
    const audit = { record: vi.fn(async () => undefined) };
    const interceptor = new AdminAuditInterceptor(new Reflector(), audit as AuditLog);
    await expect(
      firstValueFrom(interceptor.intercept(adminContext(), handled({ ok: true }))),
    ).resolves.toEqual({ ok: true });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'admin.operation',
        result: 'success',
        status: 200,
        requiredScope: 'admin.billing.read',
        actor: { credential: 'admin_secret' },
      }),
    );
  });

  it('answers when the audit fails at once, or gives up waiting', async () => {
    for (const record of [
      vi.fn(async () => Promise.reject(new Error('database down'))),
      vi.fn(async () =>
        Promise.reject(new Error('The audit event was not recorded within 3000 ms')),
      ),
    ]) {
      const interceptor = new AdminAuditInterceptor(new Reflector(), { record } as AuditLog);
      // oxlint-disable-next-line no-await-in-loop
      await expect(
        firstValueFrom(interceptor.intercept(adminContext(), handled({ ok: true }))),
      ).resolves.toEqual({ ok: true });
    }
  });

  it('records a failed operation and rethrows its error', async () => {
    const audit = { record: vi.fn(async () => undefined) };
    const interceptor = new AdminAuditInterceptor(new Reflector(), audit as AuditLog);
    const error = new HttpError(404, 'NOT_FOUND', 'Not found');
    await expect(
      firstValueFrom(
        interceptor.intercept(adminContext(), { handle: () => throwError(() => error) }),
      ),
    ).rejects.toBe(error);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ result: 'failure', status: 404 }),
    );
  });

  it('records an operator operation under the operator credential, success or failure', async () => {
    const audit = { record: vi.fn(async () => undefined) };
    const interceptor = new AdminAuditInterceptor(new Reflector(), audit as AuditLog);
    // oxlint-disable-next-line consistent-function-scoping
    const handler = () => undefined;
    Reflect.defineMetadata(ROUTE_AUDIENCE_METADATA, 'operator', handler);
    const context = (locals: Record<string, unknown>) =>
      ({
        getHandler: () => handler,
        getClass: () => Object,
        switchToHttp: () => ({
          getRequest: () => ({
            method: 'POST',
            route: { path: '/v1/operator/principals/:externalId/sessions' },
            originalUrl: '/v1/operator/principals/user-1/sessions?x=1',
          }),
          getResponse: () => ({ locals }),
        }),
      }) as unknown as ExecutionContext;
    await firstValueFrom(
      interceptor.intercept(
        context({ auditEvent: 'operator.session_opened', auditDetails: { externalId: 'user-1' } }),
        handled({ token: 'one-time-token' }),
      ),
    );
    expect(audit.record).toHaveBeenLastCalledWith({
      event: 'operator.session_opened',
      action: 'POST /v1/operator/principals/:externalId/sessions',
      resource: '/v1/operator/principals/user-1/sessions',
      result: 'success',
      status: 201,
      requestId: expect.any(String),
      actor: { credential: 'operator' },
      requiredScope: null,
      details: { externalId: 'user-1' },
    });
    await expect(
      firstValueFrom(
        interceptor.intercept(context({}), {
          handle: () => throwError(() => new HttpError(404, 'PRINCIPAL_NOT_FOUND', 'Not found')),
        }),
      ),
    ).rejects.toMatchObject({ status: 404 });
    expect(audit.record).toHaveBeenLastCalledWith(
      expect.objectContaining({
        event: 'operator.operation',
        result: 'failure',
        status: 404,
        actor: { credential: 'operator' },
      }),
    );
  });
});
