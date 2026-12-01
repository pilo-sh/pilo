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
import { toAnalyticsResponse } from './billing.mapper.js';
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
      'Every amount is listed per currency, never converted. MRR counts paid subscriptions only, brought to a month; the series is by UTC day, or by month over 12 months.',
  })
  @ApiQueryParams(analyticsQuerySchema)
  @ApiResponse({ status: 200, schema: ANALYTICS_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401)
  async analytics(
    @Query(new ZodValidationPipe(analyticsQuerySchema)) query: AnalyticsQuery,
  ): Promise<AnalyticsResponse> {
    return toAnalyticsResponse(await this.getAnalytics.execute(query.period ?? '30d'));
  }
}
