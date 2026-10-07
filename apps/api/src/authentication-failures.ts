import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AUDIT_EVENTS, AUDIT_LOG, type AuditLog } from '@pilo-platform/audit';
import { API_KEY_ID_LOCAL, CLIENT_IP_HEADER } from '@pilo-platform/http';
import {
  RATE_LIMITER,
  RateLimitExceededError,
  type RateLimiter,
  type RateLimitRule,
} from '@pilo-platform/rate-limit';
import { AUTHENTICATION_FAILURE_RULES } from './api.constants.js';
import type { AuthenticationFailureKind } from './api.types.js';
import { requestIdOf } from './request-id.js';

// Counts authentication failures and records them in the security audit log once their number
// passes the threshold, once per window (ADR-013 § 10). Called after the response is sent: it never
// delays nor changes an answer, and a problem is logged.
@Injectable()
export class AuthenticationFailures {
  private readonly logger = new Logger('AuthenticationFailures');

  constructor(
    @Inject(RATE_LIMITER) private readonly limiter: RateLimiter,
    @Inject(AUDIT_LOG) private readonly audit: AuditLog,
  ) {}

  async note(request: Request, response: Response, kind: AuthenticationFailureKind): Promise<void> {
    const rules = AUTHENTICATION_FAILURE_RULES[kind];
    const address = this.addressOf(request, response, kind);
    const requestId = requestIdOf(response);
    try {
      if (
        !(await this.exceeds(rules.count, address)) ||
        (await this.exceeds(rules.audited, address))
      ) {
        return;
      }
      const route = (request.route as { path?: string } | undefined)?.path ?? request.path;
      await this.audit.record({
        event: AUDIT_EVENTS.authenticationFailures,
        action: `${request.method} ${route}`,
        resource: null,
        result: 'failure',
        status: response.statusCode,
        requestId,
        actor: null,
        requiredScope: null,
        details: {
          kind,
          address,
          threshold: rules.count.limit,
          windowSeconds: rules.count.windowSeconds,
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

  // A person's failures are counted per visitor address, which the backend gives in X-Client-IP
  // and which is trusted only because its API key was valid; otherwise per caller address.
  private addressOf(request: Request, response: Response, kind: AuthenticationFailureKind): string {
    const visitor = request.header(CLIENT_IP_HEADER);
    if (kind === 'person' && visitor && typeof response.locals[API_KEY_ID_LOCAL] === 'string') {
      return visitor;
    }
    return request.ip ?? 'unknown';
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
