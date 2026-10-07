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
import {
  AUDIT_EVENTS,
  AUDIT_LOG,
  type AuditActor,
  type AuditDetails,
  type AuditEventName,
  type AuditLog,
  type AuditResult,
} from '@pilo-platform/audit';
import {
  AUDIT_DETAILS_LOCAL,
  AUDIT_EVENT_LOCAL,
  ROUTE_AUDIENCE_METADATA,
  ROUTE_SCOPE_METADATA,
} from '@pilo-platform/http';
import { RateLimitExceededError } from '@pilo-platform/rate-limit';
import { ADMIN_PRINCIPAL_LOCAL } from './api.constants.js';
import type { AdminPrincipal } from './api.types.js';
import { requestIdOf } from './request-id.js';

// The status the error envelope filter will answer with.
function statusOf(error: unknown): number {
  if (error instanceof HttpException) {
    return error.getStatus();
  }
  return error instanceof RateLimitExceededError ? 429 : 500;
}

// Who acted: the admin token's principal, or the transitional admin secret.
function actorOf(response: Response): AuditActor {
  const principal = response.locals[ADMIN_PRINCIPAL_LOCAL] as AdminPrincipal | undefined;
  if (!principal) {
    return { credential: 'admin_secret' };
  }
  return {
    credential: 'admin_token',
    issuer: principal.issuer,
    subject: principal.subject,
    clientId: principal.clientId,
    ...(principal.actor ? { actor: principal.actor } : {}),
    audience: principal.audience,
    tokenId: principal.tokenId,
  };
}

// Records every admin operation that passed the instance guard in the security audit log
// (ADR-013 § 10), whether it succeeds or fails: who (from the credential), the scope that
// authorized it, the route and resource, the result. Controllers may name a more precise event
// and add details (AuditTrailOf). A failure to record is logged, never hidden from operators.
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
    if (audience !== 'admin') {
      return next.handle();
    }
    const record = (status: number, result: AuditResult) => this.record(context, status, result);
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
          AUDIT_EVENTS.adminOperation,
        action: `${request.method} ${route}`,
        resource: request.originalUrl.split('?')[0] ?? null,
        result,
        status,
        requestId,
        actor: actorOf(response),
        requiredScope:
          this.reflector.get<string | undefined>(ROUTE_SCOPE_METADATA, context.getHandler()) ??
          null,
        details: (response.locals[AUDIT_DETAILS_LOCAL] as AuditDetails | undefined) ?? {},
      });
    } catch (error) {
      this.logger.error({
        message: 'Security audit event not recorded',
        requestId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
