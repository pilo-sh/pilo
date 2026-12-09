import {
  type CallHandler,
  type ExecutionContext,
  HttpException,
  Inject,
  Injectable,
  Logger,
  type NestInterceptor,
  RequestMethod,
} from '@nestjs/common';
import { HTTP_CODE_METADATA } from '@nestjs/common/constants.js';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { catchError, concatMap, from, type Observable, throwError } from 'rxjs';
import type { AuthenticatedAdmin } from '@pilo/admins';
import {
  AUDIT_EVENTS,
  AUDIT_LOG,
  type AuditActor,
  type AuditDetails,
  type AuditEventName,
  type AuditLog,
  type AuditResult,
} from '@pilo/audit';
import {
  ADMIN_ACCOUNT_LOCAL,
  AUDIT_DETAILS_LOCAL,
  AUDIT_EVENT_LOCAL,
  ROUTE_AUDIENCE_METADATA,
  ROUTE_SCOPE_METADATA,
} from '@pilo/http';
import { RateLimitExceededError } from '@pilo/rate-limit';
import { adminActorOf, adminSessionActorOf } from './admin-actor.js';
import { ADMIN_PRINCIPAL_LOCAL, AUDITED_AUDIENCES, OPERATOR_ACTOR } from './api.constants.js';
import type { AdminPrincipal } from './api.types.js';
import { requestIdOf } from './request-id.js';
import { safeError } from '@pilo/redaction';

// The status the error envelope filter will answer with.
function statusOf(error: unknown): number {
  if (error instanceof HttpException) {
    return error.getStatus();
  }
  return error instanceof RateLimitExceededError ? 429 : 500;
}

// The console session, the admin token, or the transitional admin secret on an admin route; the
// operator key on an operator route, which names nobody; no one on a failed sign-in.
function actorOf(locals: Record<string, unknown>, audience: string): AuditActor | null {
  if (audience === 'operator') {
    return OPERATOR_ACTOR;
  }
  const adminRoute = audience === 'admin';
  const account = locals[ADMIN_ACCOUNT_LOCAL] as AuthenticatedAdmin | undefined;
  if (account) {
    return adminSessionActorOf(account);
  }
  return adminRoute
    ? adminActorOf(locals[ADMIN_PRINCIPAL_LOCAL] as AdminPrincipal | undefined)
    : null;
}

// Records every admin operation that passed the instance guard in the security audit log
// (ADR-013 § 10), whether it succeeds or fails: who (from the credential), the scope that
// authorized it, the route and resource, the result. Controllers may name a more precise event
// and add details (AuditTrailOf). The console's session routes (sign-in, first run, sign-out) are
// recorded when they name their event (ADR-015 § 4). Every operation of the operator API is
// recorded the same way, under the operator credential (ADR-022 § 5). A failure to record is
// logged, never hidden from operators.
@Injectable()
export class AdminAuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger('AdminAuditInterceptor');

  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(AUDIT_LOG) private readonly audit: AuditLog,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const audience = this.reflector.getAllAndOverride<string | undefined>(ROUTE_AUDIENCE_METADATA, [
      context.getHandler(),
      context.getClass(),
    ]);
    const named = () =>
      context.switchToHttp().getResponse<Response>().locals[AUDIT_EVENT_LOCAL] !== undefined;
    if (audience === undefined || !AUDITED_AUDIENCES.includes(audience)) {
      return next.handle();
    }
    // Admin and operator routes are always recorded.
    const always = audience === 'admin' || audience === 'operator';
    // Session routes name their event in the handler, before it can fail.
    const record = (status: number, result: AuditResult) =>
      always || named() ? this.record(context, status, result, audience) : Promise.resolve();
    return next.handle().pipe(
      concatMap((value) => from(record(this.successStatus(context), 'success').then(() => value))),
      catchError((error: unknown) =>
        from(record(statusOf(error), 'failure')).pipe(concatMap(() => throwError(() => error))),
      ),
    );
  }

  private successStatus(context: ExecutionContext): number {
    const declared: unknown = Reflect.getMetadata(HTTP_CODE_METADATA, context.getHandler());
    if (typeof declared === 'number') {
      return declared;
    }
    const method = context.switchToHttp().getRequest<Request>().method;
    return method === RequestMethod[RequestMethod.POST] ? 201 : 200;
  }

  private async record(
    context: ExecutionContext,
    status: number,
    result: AuditResult,
    audience: string,
  ): Promise<void> {
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const route = (request.route as { path?: string } | undefined)?.path ?? request.path;
    const requestId = requestIdOf(response);
    try {
      await this.audit.record({
        event:
          (response.locals[AUDIT_EVENT_LOCAL] as AuditEventName | undefined) ??
          (audience === 'operator' ? AUDIT_EVENTS.operatorOperation : AUDIT_EVENTS.adminOperation),
        action: `${request.method} ${route}`,
        resource: request.originalUrl.split('?')[0] ?? null,
        result,
        status,
        requestId,
        actor: actorOf(response.locals, audience),
        requiredScope:
          this.reflector.get<string | undefined>(ROUTE_SCOPE_METADATA, context.getHandler()) ??
          null,
        details: (response.locals[AUDIT_DETAILS_LOCAL] as AuditDetails | undefined) ?? {},
      });
    } catch (error) {
      this.logger.error({
        message: 'Security audit event not recorded',
        requestId,
        error: safeError(error),
      });
    }
  }
}
