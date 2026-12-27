import { Controller, Get, Inject, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse } from '@nestjs/swagger';
import {
  AdminRoute,
  ADMIN_AREAS,
  ApiErrorResponses,
  ApiQueryParams,
  ZodValidationPipe,
} from '@pilo/http';
import { GetAnalytics } from '../../application/get-analytics.js';
import { toAnalyticsResponse, toBillingHttpError } from './billing.mapper.js';
import { ANALYTICS_RESPONSE_OPENAPI, analyticsQuerySchema } from './billing.schemas.js';
import type { AnalyticsQuery, AnalyticsResponse } from './billing.types.js';

// The admin analytics (#181): money and subscription metrics of the instance, from billing's
// revenue journal and checkouts (docs/BILLING.md § 5.8).
@AdminRoute(ADMIN_AREAS.billing)
@Controller('admin/analytics')
export class AnalyticsAdminController {
  constructor(@Inject(GetAnalytics) private readonly getAnalytics: GetAnalytics) {}

  @Get()
  @ApiOperation({
    summary: 'Revenue and subscription metrics for a period, against the previous one',
    description:
      'A period up to now, or a custom range of UTC dates (from, to) read by day, ISO week or month, optionally limited to some products. Every amount is listed per currency, never converted. MRR counts paid subscriptions only, brought to a month.',
  })
  @ApiQueryParams(analyticsQuerySchema)
  @ApiResponse({ status: 200, schema: ANALYTICS_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401)
  async analytics(
    @Query(new ZodValidationPipe(analyticsQuerySchema)) query: AnalyticsQuery,
  ): Promise<AnalyticsResponse> {
    try {
      return toAnalyticsResponse(await this.getAnalytics.execute(query));
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }
}
