import { createHash, timingSafeEqual } from 'node:crypto';
import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { AuthenticateApiKey } from '@pilo-platform/api-keys';
import { AUDIT_EVENTS, AUDIT_LOG, type AuditLog } from '@pilo-platform/audit';
import type { ApiConfig } from '@pilo-platform/config';
import {
  ROUTE_SCOPE_METADATA,
  API_KEY_ID_LOCAL,
  HttpError,
  ROUTE_AUDIENCE_METADATA,
  GRANTABLE_RUNTIME_SCOPES_LOCAL,
  grantableRuntimeScopes,
  RUNTIME_SCOPES,
  type RouteAudience,
} from '@pilo-platform/http';
import {
  RATE_LIMITER,
  RateLimitExceededError,
  type RateLimiter,
  type RateLimitRule,
} from '@pilo-platform/rate-limit';
import { AdminTokenVerifier } from './admin-token-verifier.js';
import {
  ADMIN_PRINCIPAL_LOCAL,
  API_CONFIG,
  API_ERROR_CODES,
  AUTHENTICATION_FAILURES_AUDITED_RULE,
  AUTHENTICATION_FAILURES_RULE,
  BEARER_SCHEME,
} from './api.constants.js';
import { requestIdOf } from './request-id.js';

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

function bearerToken(request: Request): string | undefined {
  const [scheme, token] = (request.header('authorization') ?? '').split(' ');
  return scheme === BEARER_SCHEME && token ? token : undefined;
}

function unauthenticated(): HttpError {
  return new HttpError(401, API_ERROR_CODES.unauthenticated, 'Missing or invalid credentials');
}

function insufficientScope(): HttpError {
  return new HttpError(
    403,
    API_ERROR_CODES.insufficientScope,
    'The credential lacks the scope this route requires',
  );
}

// Authenticates every request according to the route audience (ADR-013 § 1, docs/SECURITY.md):
// admin routes need an admin token holding the route's scope, runtime routes a usable API key
// holding it.
// Default deny (ADR-013 § 7): a route that declares no audience is refused to everyone.
// Authentication failures beyond a threshold per caller address are recorded in the security audit
// log (ADR-013 § 10), once per window.
@Injectable()
export class InstanceAuthGuard implements CanActivate {
  private readonly adminSecretDigest: Buffer | undefined;
  private readonly logger = new Logger('InstanceAuthGuard');

  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(AuthenticateApiKey) private readonly authenticateApiKey: AuthenticateApiKey,
    @Inject(AdminTokenVerifier) private readonly adminTokens: AdminTokenVerifier,
    @Inject(RATE_LIMITER) private readonly limiter: RateLimiter,
    @Inject(AUDIT_LOG) private readonly audit: AuditLog,
    @Inject(API_CONFIG) config: ApiConfig,
  ) {
    this.adminSecretDigest =
      config.adminSecret === undefined ? undefined : digest(config.adminSecret);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    try {
      return await this.authorize(context);
    } catch (error) {
      if (error instanceof HttpError && error.getStatus() === 401) {
        await this.noteAuthenticationFailure(context);
      }
      throw error;
    }
  }

  private async authorize(context: ExecutionContext): Promise<boolean> {
    const audience = this.reflector.getAllAndOverride<RouteAudience | undefined>(
      ROUTE_AUDIENCE_METADATA,
      [context.getHandler(), context.getClass()],
    );
    if (audience === 'public') {
      return true;
    }
    if (audience !== 'admin' && audience !== 'runtime') {
      throw new HttpError(403, API_ERROR_CODES.forbidden, 'This route accepts no credential');
    }

    const http = context.switchToHttp();
    const token = bearerToken(http.getRequest<Request>());
    if (!token) {
      throw unauthenticated();
    }
    if (audience === 'admin') {
      return this.authorizeAdmin(context, token, http.getResponse<Response>());
    }
    const apiKey = await this.authenticateApiKey.execute(token);
    if (!apiKey) {
      throw unauthenticated();
    }
    // Default deny (ADR-013 §§ 7, 8): the key must hold the route's scope.
    const scope = this.requiredScope(context);
    if (scope === undefined || !apiKey.allows(scope)) {
      throw insufficientScope();
    }
    // Logs and domains may name the key (AuthenticatedApiKeyId), never its secret.
    http.getResponse<Response>().locals[API_KEY_ID_LOCAL] = apiKey.id;
    return true;
  }

  private requiredScope(context: ExecutionContext): string | undefined {
    return this.reflector.get<string | undefined>(ROUTE_SCOPE_METADATA, context.getHandler());
  }

  // Default deny (ADR-013 § 7): an admin route without a declared scope is refused to everyone.
  private async authorizeAdmin(
    context: ExecutionContext,
    token: string,
    response: Response,
  ): Promise<boolean> {
    const scope = this.requiredScope(context);
    // Transitional (ADR-013 § 13): the admin secret holds every admin scope until the delegation
    // issuer exists.
    const adminSecret = this.isAdminSecret(token);
    const principal = adminSecret ? undefined : await this.adminTokens.verify(token);
    if (!adminSecret && !principal) {
      throw unauthenticated();
    }
    if (scope === undefined || (principal && !principal.scopes.includes(scope))) {
      throw insufficientScope();
    }
    if (principal) {
      response.locals[ADMIN_PRINCIPAL_LOCAL] = principal;
    }
    // What this credential may delegate to a new API key (ADR-013 § 4): the runtime scopes of its
    // delegation scopes; everything for the transitional admin secret.
    response.locals[GRANTABLE_RUNTIME_SCOPES_LOCAL] = principal
      ? grantableRuntimeScopes(principal.scopes)
      : [...RUNTIME_SCOPES];
    return true;
  }

  // Comparing fixed-length digests keeps the comparison constant-time whatever the input.
  private isAdminSecret(token: string): boolean {
    return (
      this.adminSecretDigest !== undefined && timingSafeEqual(digest(token), this.adminSecretDigest)
    );
  }

  // Counts the failure per caller address; past the threshold, records it once per window. Never
  // lets a recording problem change the answer.
  private async noteAuthenticationFailure(context: ExecutionContext): Promise<void> {
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const address = request.ip ?? 'unknown';
    const requestId = requestIdOf(http.getResponse<Response>());
    try {
      if (
        !(await this.exceeds(AUTHENTICATION_FAILURES_RULE, address)) ||
        (await this.exceeds(AUTHENTICATION_FAILURES_AUDITED_RULE, address))
      ) {
        return;
      }
      const route = (request.route as { path?: string } | undefined)?.path ?? request.path;
      await this.audit.record({
        event: AUDIT_EVENTS.authenticationFailures,
        action: `${request.method} ${route}`,
        resource: null,
        result: 'failure',
        status: 401,
        requestId,
        actor: null,
        requiredScope: null,
        details: {
          address,
          threshold: AUTHENTICATION_FAILURES_RULE.limit,
          windowSeconds: AUTHENTICATION_FAILURES_RULE.windowSeconds,
        },
      });
    } catch (error) {
      this.logger.error({
        message: 'Authentication failures not recorded',
        requestId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private async exceeds(rule: RateLimitRule, subject: string): Promise<boolean> {
    try {
      await this.limiter.consume(rule, subject);
      return false;
    } catch (error) {
      if (error instanceof RateLimitExceededError) {
        return true;
      }
      throw error;
    }
  }
}
