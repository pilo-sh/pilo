import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Response } from 'express';
import { AUDIT_DETAILS_LOCAL, AUDIT_EVENT_LOCAL } from './http.constants.js';
import type { AuditTrail, AuditTrailDetails } from './http.types.js';

function extractAuditTrail(_data: unknown, context: ExecutionContext): AuditTrail {
  const { locals } = context.switchToHttp().getResponse<Response>();
  return {
    event: (name: string) => {
      locals[AUDIT_EVENT_LOCAL] = name;
    },
    details: (details: AuditTrailDetails) => {
      const current: unknown = locals[AUDIT_DETAILS_LOCAL];
      locals[AUDIT_DETAILS_LOCAL] = { ...(current as AuditTrailDetails | undefined), ...details };
    },
  };
}

// Parameter decorator: lets an admin controller name the audit event of its operation and add
// structured details (never request bodies, tokens or secrets). Recorded whether the operation
// succeeds or fails.
export const AuditTrailOf = createParamDecorator(extractAuditTrail);
