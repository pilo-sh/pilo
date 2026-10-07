import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  ApiErrorResponses,
  ApiSessionTokenHeader,
  RuntimeRoute,
  SessionToken,
  ZodValidationPipe,
  RUNTIME_AREAS,
} from '@pilo-platform/http';
import { USAGE_GROUPINGS } from '../../application/usage.constants.js';
import { GetMyCredits } from '../../application/get-my-credits.js';
import { GetUsageReport } from '../../application/get-usage-report.js';
import { ORGANIZATION_ID_EXAMPLE } from './usage.constants.js';
import {
  assertOrganizationId,
  toCreditsResponse,
  toUsageHttpError,
  toUsageReportResponse,
} from './usage.mapper.js';
import {
  CREDITS_RESPONSE_OPENAPI,
  USAGE_REPORT_RESPONSE_OPENAPI,
  usageReportQuerySchema,
} from './usage.schemas.js';
import type { CreditsResponse, UsageReportQuery, UsageReportResponse } from './usage.types.js';

// An organization's credits and usage for the signed-in person.
@ApiTags('Organizations · Credits')
@RuntimeRoute(RUNTIME_AREAS.usage)
@ApiSessionTokenHeader()
@Controller('organizations/:id')
export class CreditsController {
  constructor(
    @Inject(GetMyCredits) private readonly credits: GetMyCredits,
    @Inject(GetUsageReport) private readonly report: GetUsageReport,
  ) {}

  @Get('credits')
  @ApiOperation({
    summary: "The organization's credits (every member)",
    description:
      'Available, debt, allowance and use of the current period, included meter quantities.',
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: CREDITS_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 403, 404)
  async show(
    @SessionToken() sessionToken: string,
    @Param('id') organizationId: string,
  ): Promise<CreditsResponse> {
    assertOrganizationId(organizationId);
    try {
      return toCreditsResponse(await this.credits.execute({ sessionToken, organizationId }));
    } catch (error) {
      throw toUsageHttpError(error);
    }
  }

  @Get('usage')
  @ApiOperation({
    summary: 'Consumption aggregated by day (UTC), meter or project (billing.manage)',
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiQuery({ name: 'from', required: true })
  @ApiQuery({ name: 'to', required: true })
  @ApiQuery({ name: 'groupBy', required: false, enum: USAGE_GROUPINGS })
  @ApiResponse({ status: 200, schema: USAGE_REPORT_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 403, 404)
  async usage(
    @SessionToken() sessionToken: string,
    @Param('id') organizationId: string,
    @Query(new ZodValidationPipe(usageReportQuerySchema)) query: UsageReportQuery,
  ): Promise<UsageReportResponse> {
    assertOrganizationId(organizationId);
    try {
      const rows = await this.report.execute({
        sessionToken,
        organizationId,
        from: new Date(query.from),
        to: new Date(query.to),
        groupBy: query.groupBy,
      });
      return toUsageReportResponse(query.groupBy, rows);
    } catch (error) {
      throw toUsageHttpError(error);
    }
  }
}
