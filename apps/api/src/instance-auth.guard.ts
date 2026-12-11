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
import {
  ADMIN_CSRF_HEADER,
  ADMIN_KEY_SECRET_PREFIX,
  ADMIN_ROLE_SCOPES,
  AuthenticateAdminKey,
  AuthenticateAdminSession,
  adminKeyScopesFor,
  ListOwnApplications,
  ADMIN_APPLICATION_HEADER,
  adminSessionTokenOf,
  type AuthenticatedAdmin,
} from '@pilo/admins';
import { AuthenticateApiKey } from '@pilo/api-keys';
import { AUDIT_EVENTS, AUDIT_LOG, type AuditActor, type AuditLog } from '@pilo/audit';
import type { ApiConfig } from '@pilo/config';
import {
  ADMIN_ACCOUNT_LOCAL,
  ADMIN_KEY_LOCAL,
  ADMIN_KEY_NOT_ALLOWED_CODE,
  ADMIN_KEY_REFUSED_SCOPES,
  ADMIN_SCOPES_LOCAL,
  ROUTE_SCOPE_METADATA,
  API_KEY_ID_LOCAL,
  APPLICATION_ID_LOCAL,
  HttpError,
  NOT_ON_OPERATED_INSTANCE_CODE,
  ROUTE_AUDIENCE_METADATA,
  ROUTE_INSTANCE_LEVEL_METADATA,
  additionalScopesOf,
  isSessionOnly,
  GRANTABLE_RUNTIME_SCOPES_LOCAL,
  grantableRuntimeScopes,
  resolveRouteScope,
  RUNTIME_SCOPES,
  type RouteAudience,
  type RuntimeGrants,
} from '@pilo/http';
import { DEFAULT_APPLICATION_ID } from '@pilo/database';
import { adminActorOf, adminKeyActorOf, adminSessionActorOf } from './admin-actor.js';
import { AdminTokenVerifier } from './admin-token-verifier.js';
import {
  ADMIN_PRINCIPAL_LOCAL,
  API_CONFIG,
  API_ERROR_CODES,
  BEARER_SCHEME,
  CONSOLE_AUDIENCES,
  GUARDED_AUDIENCES,
  SAFE_METHODS,
} from './api.constants.js';
import { requestIdOf } from './request-id.js';
import { safeError } from '@pilo/redaction';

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

function notFound(): HttpError {
  return new HttpError(404, API_ERROR_CODES.notFound, 'Not found');
}

function notOnOperatedInstance(): HttpError {
  return new HttpError(
    404,
    NOT_ON_OPERATED_INSTANCE_CODE,
    'This route does not exist on an instance run by an operator',
  );
}

// An admin API key on a route no admin key opens, whatever its scopes (ADR-024 § 5).
function adminKeyNotAllowed(): HttpError {
  return new HttpError(
    403,
    ADMIN_KEY_NOT_ALLOWED_CODE,
    'An admin API key cannot call this route: sign in to the console',
  );
}

function insufficientScope(): HttpError {
  return new HttpError(
    403,
    API_ERROR_CODES.insufficientScope,
    'The credential lacks the scope this route requires',
  );
}

// Authenticates every request according to the route audience (ADR-013 § 1, ADR-015 § 4,
// docs/SECURITY.md): admin routes need a console session (or an admin token) whose scopes hold the
// route's, runtime routes a usable API key holding it. The console's routes (admin, session,
// sign-in) answer on the console's host only when it is set, and a request made with the session
// cookie that changes something carries the session's CSRF token. Operator routes take the
// operator key and nothing else, and do not exist on an instance without one (ADR-022 § 5).
// Instance-level routes are the reverse: they do not exist on an operated instance, whose people
// manage an application and never the instance (ADR-022 § 8).
// Default deny (ADR-013 § 7): a route that declares no audience is refused to everyone.
// An authenticated admin credential refused for lacking the route's scope is recorded in the security
// audit log here (ADR-013 § 10): the audit interceptor only sees requests the guard let through.
// Authentication failures are counted by the error envelope filter.
@Injectable()
export class InstanceAuthGuard implements CanActivate {
  private readonly adminSecretDigest: Buffer | undefined;
  private readonly operatorKeyDigest: Buffer | undefined;
  private readonly logger = new Logger('InstanceAuthGuard');

  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(AuthenticateApiKey) private readonly authenticateApiKey: AuthenticateApiKey,
    @Inject(AuthenticateAdminKey) private readonly authenticateAdminKey: AuthenticateAdminKey,
    @Inject(AdminTokenVerifier) private readonly adminTokens: AdminTokenVerifier,
    @Inject(AuthenticateAdminSession) private readonly adminSessions: AuthenticateAdminSession,
    @Inject(ListOwnApplications) private readonly ownApplications: ListOwnApplications,
    @Inject(AUDIT_LOG) private readonly audit: AuditLog,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {
    this.adminSecretDigest =
      config.adminSecret === undefined ? undefined : digest(config.adminSecret);
    this.operatorKeyDigest =
      config.operatorApiKey === undefined ? undefined : digest(config.operatorApiKey);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // Before anything is read of the request: the answer is the same whatever is presented.
    if (this.config.instanceMode === 'operated' && this.isInstanceLevel(context)) {
      throw notOnOperatedInstance();
    }
    const audience = this.reflector.getAllAndOverride<RouteAudience | undefined>(
      ROUTE_AUDIENCE_METADATA,
      [context.getHandler(), context.getClass()],
    );
    if (audience === 'public') {
      return true;
    }
    if (audience === undefined || !GUARDED_AUDIENCES.includes(audience)) {
      throw new HttpError(403, API_ERROR_CODES.forbidden, 'This route accepts no credential');
    }

    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    if (audience === 'operator') {
      return this.authorizeOperator(request);
    }
    if (CONSOLE_AUDIENCES.includes(audience)) {
      this.assertConsoleHost(request);
    }
    if (audience === 'admin-public') {
      // A cross-site form can post urlencoded or text bodies without a preflight, never JSON.
      if (!SAFE_METHODS.includes(request.method) && !request.is('application/json')) {
        throw new HttpError(415, API_ERROR_CODES.unsupportedMediaType, 'A JSON body is required');
      }
      return true;
    }
    const token = bearerToken(request);
    if (audience !== 'runtime') {
      // A bearer credential on an admin route: an admin API key (ADR-024), or, transitional
      // (ADR-013 § 13), an admin token or the admin secret until they are removed (ADR-015 § 5).
      // A route a console session alone opens reads no bearer credential.
      return audience === 'admin' && token && !isSessionOnly(context.getHandler())
        ? this.authorizeAdmin(context, token, request, response)
        : this.authorizeSession(context, audience, request, response);
    }
    if (!token) {
      throw unauthenticated();
    }
    const presented = await this.authenticateApiKey.execute(token);
    if (!presented) {
      throw unauthenticated();
    }
    const { apiKey } = presented;
    // Default deny (ADR-013 §§ 7, 8): the key must hold the route's scope; a data route's scope is
    // its collection's (ADR-014 § 5).
    const declared = this.requiredScope(context);
    const scope =
      declared === undefined
        ? undefined
        : resolveRouteScope(declared, http.getRequest<Request>().params);
    if (scope === undefined || !apiKey.allows(scope)) {
      throw insufficientScope();
    }
    // Logs and domains may name the key (AuthenticatedApiKeyId), never its secret.
    http.getResponse<Response>().locals[API_KEY_ID_LOCAL] = apiKey.id;
    // The route then runs for the key's application (ApplicationScopeInterceptor).
    http.getResponse<Response>().locals[APPLICATION_ID_LOCAL] = presented.applicationId;
    return true;
  }

  private isInstanceLevel(context: ExecutionContext): boolean {
    return (
      this.reflector.get<boolean | undefined>(
        ROUTE_INSTANCE_LEVEL_METADATA,
        context.getHandler(),
      ) === true
    );
  }

  private requiredScope(context: ExecutionContext): string | undefined {
    return this.reflector.get<string | undefined>(ROUTE_SCOPE_METADATA, context.getHandler());
  }

  // The first scope an admin route requires that the credential lacks: its own, then those it
  // requires beside it (AdminAlsoRequires). null when it holds them all; undefined when the
  // route declares none, which is refused to everyone.
  private missingAdminScope(
    context: ExecutionContext,
    held: readonly string[],
  ): string | null | undefined {
    const scope = this.requiredScope(context);
    if (scope === undefined) {
      return undefined;
    }
    return (
      [scope, ...additionalScopesOf(context.getHandler())].find(
        (required) => !held.includes(required),
      ) ?? null
    );
  }

  // The operator API (ADR-022 § 5) is an audience of its own: without an operator key its routes
  // do not exist, like an unknown path, whatever is presented; with one, that key alone opens
  // them, never an admin session, an admin token, the admin secret or an API key. Comparing
  // fixed-length digests keeps the comparison constant-time whatever the input.
  private authorizeOperator(request: Request): boolean {
    if (this.operatorKeyDigest === undefined) {
      throw notFound();
    }
    const token = bearerToken(request);
    if (!token || !timingSafeEqual(digest(token), this.operatorKeyDigest)) {
      throw unauthenticated();
    }
    return true;
  }

  // With CONSOLE_HOST set, the console and the admin API do not exist on any other host.
  private assertConsoleHost(request: Request): void {
    const host = this.config.consoleHost;
    if (host !== undefined && request.hostname !== host) {
      throw notFound();
    }
  }

  // A console session (ADR-015 § 4): the person's role in the application the request names gives
  // its scopes; a person has no role outside an application. Default deny: an admin route without
  // a declared scope is refused to every role.
  private async authorizeSession(
    context: ExecutionContext,
    audience: RouteAudience,
    request: Request,
    response: Response,
  ): Promise<boolean> {
    const token = adminSessionTokenOf(request);
    const admin = token === undefined ? null : await this.adminSessions.execute(token);
    if (!admin) {
      throw unauthenticated();
    }
    if (!SAFE_METHODS.includes(request.method) && !this.hasCsrfToken(request, admin)) {
      throw new HttpError(
        403,
        API_ERROR_CODES.csrfTokenInvalid,
        `A request changing something sends the session's CSRF token in ${ADMIN_CSRF_HEADER}`,
      );
    }
    if (audience === 'admin-session') {
      response.locals[ADMIN_ACCOUNT_LOCAL] = admin;
      return true;
    }
    // The application the console names (#326), the default one otherwise: the person must
    // administer it, else it does not exist for them; their role there gives their scopes.
    const applicationId = request.header(ADMIN_APPLICATION_HEADER) ?? DEFAULT_APPLICATION_ID;
    const membership = (await this.ownApplications.execute(admin.id)).find(
      (application) => application.id === applicationId,
    );
    if (!membership) {
      throw notFound();
    }
    response.locals[ADMIN_ACCOUNT_LOCAL] = admin;
    response.locals[APPLICATION_ID_LOCAL] = applicationId;
    const scopes = ADMIN_ROLE_SCOPES[membership.role];
    const missing = this.missingAdminScope(context, scopes);
    if (missing !== null) {
      await this.recordAccessDenied(context, adminSessionActorOf(admin), missing, applicationId);
      throw insufficientScope();
    }
    response.locals[ADMIN_SCOPES_LOCAL] = scopes;
    const grants: RuntimeGrants = { scopes: grantableRuntimeScopes(scopes), everyDataScope: false };
    response.locals[GRANTABLE_RUNTIME_SCOPES_LOCAL] = grants;
    return true;
  }

  private hasCsrfToken(request: Request, admin: AuthenticatedAdmin): boolean {
    const sent = request.header(ADMIN_CSRF_HEADER);
    return sent !== undefined && timingSafeEqual(digest(sent), digest(admin.csrfToken));
  }

  // Default deny (ADR-013 § 7): an admin route without a declared scope is refused to everyone.
  private async authorizeAdmin(
    context: ExecutionContext,
    token: string,
    request: Request,
    response: Response,
  ): Promise<boolean> {
    const scope = this.requiredScope(context);
    // Transitional (ADR-013 § 13): the admin secret holds every admin scope until the delegation
    // issuer exists.
    const adminSecret = this.isAdminSecret(token);
    if (!adminSecret && token.startsWith(ADMIN_KEY_SECRET_PREFIX)) {
      return this.authorizeAdminKey(context, token, request, response);
    }
    const principal = adminSecret ? undefined : await this.adminTokens.verify(token);
    if (!adminSecret && !principal) {
      throw unauthenticated();
    }
    const missing = principal ? this.missingAdminScope(context, principal.scopes) : null;
    if (scope === undefined || missing !== null) {
      await this.recordAccessDenied(
        context,
        adminActorOf(principal),
        missing ?? scope,
        DEFAULT_APPLICATION_ID,
      );
      throw insufficientScope();
    }
    if (principal) {
      response.locals[ADMIN_PRINCIPAL_LOCAL] = principal;
    }
    // What this credential may delegate to a new API key (ADR-013 § 4, ADR-014 § 5): the runtime
    // scopes of its delegation scopes; every runtime scope for the transitional admin secret, data
    // scopes included (the instance then grants those of its usable collections only).
    const grants: RuntimeGrants = principal
      ? { scopes: grantableRuntimeScopes(principal.scopes), everyDataScope: false }
      : { scopes: [...RUNTIME_SCOPES], everyDataScope: true };
    response.locals[GRANTABLE_RUNTIME_SCOPES_LOCAL] = grants;
    return true;
  }

  // An admin API key (ADR-024): a bearer credential of one application's admin API. The key is
  // found by the hash of its secret, compared again in constant time, and must be usable; the
  // request acts for its application, which a request naming another one (x-pilo-application)
  // never reaches: the answer is then that of an unknown key. Its creator's role in that
  // application, read now, bounds what it may use: its own scopes within those the role lets a key
  // use, nothing when the creator holds no role there any more (unknown key too). Some routes open
  // to no key whatever its scopes (the deny-list, ADR-024 § 5); the others need every scope they
  // require among the usable ones. A key delegates nothing to a new runtime key.
  private async authorizeAdminKey(
    context: ExecutionContext,
    token: string,
    request: Request,
    response: Response,
  ): Promise<boolean> {
    const presented = await this.authenticateAdminKey.execute({
      secret: token,
      applicationId: request.header(ADMIN_APPLICATION_HEADER),
    });
    if (!presented) {
      throw unauthenticated();
    }
    const { adminKey, applicationId, createdBy, creatorRole } = presented;
    const { id, prefix } = adminKey.toState();
    const actor = adminKeyActorOf({ id, prefix, createdBy });
    if (this.refusesAdminKeys(context)) {
      await this.recordAccessDenied(context, actor, this.requiredScope(context), applicationId);
      throw adminKeyNotAllowed();
    }
    const usable = adminKey.scopesWithin(adminKeyScopesFor(creatorRole));
    const missing = this.missingAdminScope(context, usable);
    if (missing !== null) {
      await this.recordAccessDenied(context, actor, missing, applicationId);
      throw insufficientScope();
    }
    response.locals[ADMIN_KEY_LOCAL] = { id, prefix, createdBy };
    response.locals[APPLICATION_ID_LOCAL] = applicationId;
    response.locals[ADMIN_SCOPES_LOCAL] = usable;
    const grants: RuntimeGrants = { scopes: [], everyDataScope: false };
    response.locals[GRANTABLE_RUNTIME_SCOPES_LOCAL] = grants;
    return true;
  }

  // The deny-list of admin keys (ADR-024 § 5), whatever the key holds: a route about the instance
  // as a whole (ADR-022 § 8), a route a console session alone opens, and every route requiring a
  // refused scope (the admins and their roles, the admin keys, creating and revoking runtime API
  // keys), its own or one beside it. A route declaring no scope is refused to everyone anyway.
  private refusesAdminKeys(context: ExecutionContext): boolean {
    const handler = context.getHandler();
    const scope = this.requiredScope(context);
    return (
      this.isInstanceLevel(context) ||
      isSessionOnly(handler) ||
      scope === undefined ||
      [scope, ...additionalScopesOf(handler)].some((required) =>
        ADMIN_KEY_REFUSED_SCOPES.includes(required),
      )
    );
  }

  // Comparing fixed-length digests keeps the comparison constant-time whatever the input.
  private isAdminSecret(token: string): boolean {
    return (
      this.adminSecretDigest !== undefined && timingSafeEqual(digest(token), this.adminSecretDigest)
    );
  }

  // The missing scope is recorded as the required one: the scope that would have authorized it.
  private async recordAccessDenied(
    context: ExecutionContext,
    actor: AuditActor,
    scope: string | undefined,
    applicationId: string,
  ): Promise<void> {
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const route = (request.route as { path?: string } | undefined)?.path ?? request.path;
    const requestId = requestIdOf(response);
    try {
      await this.audit.record({
        event: AUDIT_EVENTS.adminAccessDenied,
        action: `${request.method} ${route}`,
        resource: request.originalUrl.split('?')[0] ?? null,
        result: 'failure',
        status: 403,
        requestId,
        actor,
        requiredScope: scope ?? null,
        details: {},
        applicationId,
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
