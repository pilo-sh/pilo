import { Controller, Get, Inject, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse } from '@nestjs/swagger';
import { AUDIT_LOG_READER, type AuditLogReader, type RecordedAuditEvent } from '@pilo/audit';
import { scopedApplicationId } from '@pilo/database';
import { pageSlice } from '@pilo/pagination';
import {
  ADMIN_AREAS,
  AdminRoute,
  ApiErrorResponses,
  ApiQueryParams,
  HttpError,
  pageRequest,
  pageResponse,
  ZodValidationPipe,
} from '@pilo/http';
import { API_ERROR_CODES } from './api.constants.js';
import { AUDIT_LOG_RESPONSE_OPENAPI, auditLogQuerySchema } from './api.schemas.js';
import type { AuditEventResponse, AuditLogQuery, AuditLogResponse } from './api.types.js';

function toAuditEventResponse(event: RecordedAuditEvent): AuditEventResponse {
  return {
    ...event,
    occurredAt: event.occurredAt.toISOString(),
    result: event.result === 'success' ? 'success' : 'failure',
  };
}

// The application's security audit log (ADR-024 § 8), read by its owners and admins
// (`admin.audit.read`), in the console or with an admin API key holding the scope: the events of
// the application the request acts for, never another one's, nor what is about the instance as a
// whole (sign-ins, the first run, the operator API).
@AdminRoute(ADMIN_AREAS.audit)
@Controller('admin/audit-log')
export class AuditLogController {
  constructor(@Inject(AUDIT_LOG_READER) private readonly reader: AuditLogReader) {}

  @Get()
  @ApiOperation({
    summary: "Read the application's security audit log, newest first",
    description:
      'Every admin operation on the application (success or failure, refusals for a missing scope included), with who acted: an admin in the console (`admin_session`), an admin API key and the admin who created it (`admin_key`), or the transitional admin token and admin secret. Paginated (`limit`, `cursor`); filtered by `actor`, `event`, `action` and a [`from`, `to`) range. Events recorded before this route existed name no application and are not listed.',
  })
  @ApiQueryParams(auditLogQuerySchema)
  @ApiResponse({ status: 200, schema: AUDIT_LOG_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401)
  async list(
    @Query(new ZodValidationPipe(auditLogQuerySchema)) query: AuditLogQuery,
  ): Promise<AuditLogResponse> {
    const applicationId = scopedApplicationId();
    // Fail closed: the request always acts for an application here (ApplicationScopeInterceptor).
    if (applicationId === undefined) {
      throw new HttpError(401, API_ERROR_CODES.unauthenticated, 'Missing or invalid credentials');
    }
    const { limit, cursor, ...filters } = query;
    const page = pageRequest({ limit, cursor });
    const rows = await this.reader.list({ applicationId, ...filters }, page);
    return pageResponse(pageSlice(rows, page), toAuditEventResponse);
  }
}
