import { Controller, Get, Inject, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse } from '@nestjs/swagger';
import {
  ADMIN_AREAS,
  AdminRoute,
  ApiErrorResponses,
  ZodValidationPipe,
} from '@pilo-platform/http';
import { ListSalesSubscriptions } from '../../application/list-sales-subscriptions.js';
import { toSalesSubscriptionListResponse } from './catalog.mapper.js';
import {
  SALES_SUBSCRIPTION_LIST_RESPONSE_OPENAPI,
  salesSubscriptionQuerySchema,
} from './catalog.schemas.js';
import type { SalesSubscriptionListResponse, SalesSubscriptionQuery } from './catalog.types.js';

// The admin's Sales lists: every organization's subscriptions, newest first.
@AdminRoute(ADMIN_AREAS.subscriptions)
@Controller('admin/sales')
export class SalesAdminController {
  constructor(
    @Inject(ListSalesSubscriptions) private readonly listSubscriptions: ListSalesSubscriptions,
  ) {}

  @Get('subscriptions')
  @ApiOperation({
    summary: 'List every subscription of the instance, newest first, with counts per status',
    description:
      '`q` finds organizations like the admin organizations list (at most 100 organizations). Past due comes from billing.',
  })
  @ApiResponse({ status: 200, schema: SALES_SUBSCRIPTION_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401)
  async subscriptions(
    @Query(new ZodValidationPipe(salesSubscriptionQuerySchema)) query: SalesSubscriptionQuery,
  ): Promise<SalesSubscriptionListResponse> {
    return toSalesSubscriptionListResponse(
      await this.listSubscriptions.execute({
        status: query.status,
        offerKey: query.offer,
        query: query.q,
        before: query.cursor,
        limit: query.limit,
      }),
    );
  }
}
