import { Controller, Get, Inject, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse } from '@nestjs/swagger';
import {
  AdminRoute,
  ADMIN_AREAS,
  ApiErrorResponses,
  ZodValidationPipe,
  ApiQueryParams,
} from '@pilo/http';
import { ListSalesCheckouts } from '../../application/list-sales-checkouts.js';
import { toSalesCheckoutListResponse } from './billing.mapper.js';
import {
  SALES_CHECKOUT_LIST_RESPONSE_OPENAPI,
  salesCheckoutQuerySchema,
} from './billing.schemas.js';
import type { SalesCheckoutListResponse, SalesCheckoutQuery } from './billing.types.js';

// The admin's Sales list of checkouts, next to the catalog's lists of subscriptions and
// purchases: only billing knows a checkout that was never paid.
@AdminRoute(ADMIN_AREAS.subscriptions)
@Controller('admin/sales')
export class SalesCheckoutsAdminController {
  constructor(@Inject(ListSalesCheckouts) private readonly listCheckouts: ListSalesCheckouts) {}

  @Get('checkouts')
  @ApiOperation({
    summary: 'List every checkout of the instance, newest first, with counts per status',
    description:
      '`q` finds organizations like the admin organizations list (at most 100 organizations). PENDING: still payable at the provider; PAID: confirmed by the provider, which granted the sale.',
  })
  @ApiQueryParams(salesCheckoutQuerySchema)
  @ApiResponse({ status: 200, schema: SALES_CHECKOUT_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401)
  async checkouts(
    @Query(new ZodValidationPipe(salesCheckoutQuerySchema)) query: SalesCheckoutQuery,
  ): Promise<SalesCheckoutListResponse> {
    return toSalesCheckoutListResponse(
      await this.listCheckouts.execute({
        status: query.status,
        query: query.q,
        from: query.from,
        to: query.to,
        before: query.cursor,
        limit: query.limit,
      }),
    );
  }
}
