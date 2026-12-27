import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import {
  AdminRoute,
  ApiErrorResponses,
  ZodValidationPipe,
  ADMIN_AREAS,
  ApiQueryParams,
  pageRequest,
  pageResponse,
} from '@pilo/http';
import { GetOrganizationCredits } from '../../application/get-organization-credits.js';
import { GrantCredits } from '../../application/grant-credits.js';
import { GetUsageReport } from '../../application/get-usage-report.js';
import { ListLedger } from '../../application/list-ledger.js';
import { ListUsageEvents } from '../../application/list-usage-events.js';
import { ORGANIZATION_ID_EXAMPLE } from './usage.constants.js';
import {
  assertOrganizationId,
  toCreditsResponse,
  toAdminUsageEventListResponse,
  toLedgerResponse,
  toUsageReportItem,
  toUsageHttpError,
} from './usage.mapper.js';
import {
  CREDITS_RESPONSE_OPENAPI,
  GRANT_CREDITS_OPENAPI,
  grantCreditsSchema,
  LEDGER_RESPONSE_OPENAPI,
  ledgerQuerySchema,
  ADMIN_USAGE_EVENT_LIST_RESPONSE_OPENAPI,
  USAGE_REPORT_RESPONSE_OPENAPI,
  usageEventsQuerySchema,
  usageReportQuerySchema,
} from './usage.schemas.js';
import type {
  CreditsResponse,
  GrantCreditsBody,
  LedgerQuery,
  AdminUsageEventListResponse,
  UsageEventsQuery,
  UsageReportQuery,
  UsageReportResponse,
  LedgerResponse,
} from './usage.types.js';

// An organization's credits seen by the instance's admin.
@AdminRoute(ADMIN_AREAS.usage)
@Controller('admin/organizations/:id')
export class CreditsAdminController {
  constructor(
    @Inject(GetOrganizationCredits) private readonly credits: GetOrganizationCredits,
    @Inject(GrantCredits) private readonly grantCredits: GrantCredits,
    @Inject(ListLedger) private readonly listLedger: ListLedger,
    @Inject(GetUsageReport) private readonly report: GetUsageReport,
    @Inject(ListUsageEvents) private readonly listEvents: ListUsageEvents,
  ) {}

  @Get('credits')
  @ApiOperation({ summary: "An organization's credits" })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: CREDITS_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 404)
  async show(@Param('id') organizationId: string): Promise<CreditsResponse> {
    assertOrganizationId(organizationId);
    try {
      return toCreditsResponse(await this.credits.execute({ organizationId }));
    } catch (error) {
      throw toUsageHttpError(error);
    }
  }

  @Post('credit-grants')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Product credits by hand',
    description:
      'Commercial gesture, early access…, with or without expiry. They repay the debt first.',
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiBody({ schema: GRANT_CREDITS_OPENAPI })
  @ApiResponse({ status: 201, schema: CREDITS_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async grant(
    @Param('id') organizationId: string,
    @Body(new ZodValidationPipe(grantCreditsSchema)) body: GrantCreditsBody,
  ): Promise<CreditsResponse> {
    assertOrganizationId(organizationId);
    try {
      return toCreditsResponse(
        await this.grantCredits.execute({
          organizationId,
          credits: body.credits,
          reason: body.reason,
          expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
        }),
      );
    } catch (error) {
      throw toUsageHttpError(error);
    }
  }

  @Get('ledger')
  @ApiOperation({ summary: "An organization's credit ledger, most recent first (100 per page)" })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiQueryParams(ledgerQuerySchema)
  @ApiResponse({ status: 200, schema: LEDGER_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async ledger(
    @Param('id') organizationId: string,
    @Query(new ZodValidationPipe(ledgerQuerySchema)) query: LedgerQuery,
  ): Promise<LedgerResponse> {
    assertOrganizationId(organizationId);
    try {
      return toLedgerResponse(
        await this.listLedger.execute({
          organizationId,
          before: query.before ? new Date(query.before) : undefined,
        }),
      );
    } catch (error) {
      throw toUsageHttpError(error);
    }
  }

  @Get('usage')
  @ApiOperation({
    summary: "An organization's consumption aggregated by day (UTC), meter or project",
    description:
      'The report organization members read with billing.manage (#534). `groupBy=meter` with the current period gives the totals per meter.',
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiQueryParams(usageReportQuerySchema)
  @ApiResponse({ status: 200, schema: USAGE_REPORT_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async usage(
    @Param('id') organizationId: string,
    @Query(new ZodValidationPipe(usageReportQuerySchema)) query: UsageReportQuery,
  ): Promise<UsageReportResponse> {
    assertOrganizationId(organizationId);
    try {
      const page = await this.report.forAdmin({
        organizationId,
        from: new Date(query.from),
        to: new Date(query.to),
        groupBy: query.groupBy,
        page: pageRequest(query),
      });
      return { groupBy: query.groupBy, ...pageResponse(page, toUsageReportItem) };
    } catch (error) {
      throw toUsageHttpError(error);
    }
  }

  @Get('usage-events')
  @ApiOperation({
    summary: "An organization's usage events, most recent first (50 per page)",
    description:
      'Each event with its rated items and metadata (#534). The next page: `before` set to the last `recordedAt`.',
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiQueryParams(usageEventsQuerySchema)
  @ApiResponse({ status: 200, schema: ADMIN_USAGE_EVENT_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async usageEvents(
    @Param('id') organizationId: string,
    @Query(new ZodValidationPipe(usageEventsQuerySchema)) query: UsageEventsQuery,
  ): Promise<AdminUsageEventListResponse> {
    assertOrganizationId(organizationId);
    try {
      return toAdminUsageEventListResponse(
        await this.listEvents.execute({
          organizationId,
          before: query.before ? new Date(query.before) : undefined,
        }),
      );
    } catch (error) {
      throw toUsageHttpError(error);
    }
  }
}
