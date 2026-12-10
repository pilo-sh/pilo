import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  ApiSessionTokenHeader,
  RuntimeRoute,
  SessionToken,
  ZodValidationPipe,
  RUNTIME_AREAS,
  ApiQueryParams,
  ApiErrorCodes,
  pageRequest,
  pageResponse,
} from '@pilo/http';
import { GetMyCredits } from '../../application/get-my-credits.js';
import { GetUsageReport } from '../../application/get-usage-report.js';
import { ORGANIZATION_ID_EXAMPLE, USAGE_ERROR_CODES } from './usage.constants.js';
import {
  assertOrganizationId,
  toCreditsResponse,
  toUsageHttpError,
  toUsageReportItem,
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
@Controller('organizations/:organizationId')
export class CreditsController {
  constructor(
    @Inject(GetMyCredits) private readonly credits: GetMyCredits,
    @Inject(GetUsageReport) private readonly report: GetUsageReport,
  ) {}

  @Get('credits')
  @ApiOperation({
    operationId: 'usage.getCredits',
    summary: "The organization's credits (every member)",
    description:
      'Available, debt, allowance and use of the current period, included meter quantities.',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: CREDITS_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    401: [USAGE_ERROR_CODES.sessionInvalid],
    403: [USAGE_ERROR_CODES.accessPending, USAGE_ERROR_CODES.forbidden],
    404: [USAGE_ERROR_CODES.organizationNotFound],
  })
  async show(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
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
    operationId: 'usage.getUsage',
    summary: 'Consumption aggregated by day (UTC), meter or project (billing.manage)',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiQueryParams(usageReportQuerySchema)
  @ApiResponse({ status: 200, schema: USAGE_REPORT_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [USAGE_ERROR_CODES.invalidRequest],
    401: [USAGE_ERROR_CODES.sessionInvalid],
    403: [USAGE_ERROR_CODES.accessPending, USAGE_ERROR_CODES.forbidden],
    404: [USAGE_ERROR_CODES.organizationNotFound],
  })
  async usage(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
    @Query(new ZodValidationPipe(usageReportQuerySchema)) query: UsageReportQuery,
  ): Promise<UsageReportResponse> {
    assertOrganizationId(organizationId);
    try {
      const page = await this.report.execute({
        sessionToken,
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
}
