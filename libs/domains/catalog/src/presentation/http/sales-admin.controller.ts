import { Controller, Get, Inject, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse } from '@nestjs/swagger';
import {
  ADMIN_AREAS,
  AdminRoute,
  ApiErrorResponses,
  ZodValidationPipe,
  ApiQueryParams,
} from '@pilo/http';
import { ListSalesPurchases } from '../../application/list-sales-purchases.js';
import { ListSalesSubscriptions } from '../../application/list-sales-subscriptions.js';
import { toSalesPurchaseListResponse, toSalesSubscriptionListResponse } from './catalog.mapper.js';
import {
  SALES_PURCHASE_LIST_RESPONSE_OPENAPI,
  SALES_SUBSCRIPTION_LIST_RESPONSE_OPENAPI,
  salesPurchaseQuerySchema,
  salesSubscriptionQuerySchema,
} from './catalog.schemas.js';
import type {
  SalesPurchaseListResponse,
  SalesPurchaseQuery,
  SalesSubscriptionListResponse,
  SalesSubscriptionQuery,
} from './catalog.types.js';

// The admin's Sales lists: every organization's subscriptions and purchases, newest first.
@AdminRoute(ADMIN_AREAS.subscriptions)
@Controller('admin/sales')
export class SalesAdminController {
  constructor(
    @Inject(ListSalesSubscriptions) private readonly listSubscriptions: ListSalesSubscriptions,
    @Inject(ListSalesPurchases) private readonly listPurchases: ListSalesPurchases,
  ) {}

  @Get('subscriptions')
  @ApiOperation({
    summary: 'List every subscription of the instance, newest first, with counts per status',
    description:
      '`q` finds organizations like the admin organizations list (at most 100 organizations). Past due comes from billing.',
  })
  @ApiQueryParams(salesSubscriptionQuerySchema)
  @ApiResponse({ status: 200, schema: SALES_SUBSCRIPTION_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401)
  async subscriptions(
    @Query(new ZodValidationPipe(salesSubscriptionQuerySchema)) query: SalesSubscriptionQuery,
  ): Promise<SalesSubscriptionListResponse> {
    return toSalesSubscriptionListResponse(
      await this.listSubscriptions.execute({
        status: query.status,
        productKey: query.product,
        query: query.q,
        from: query.from,
        to: query.to,
        before: query.cursor,
        limit: query.limit,
      }),
    );
  }

  @Get('purchases')
  @ApiOperation({
    summary: 'List every purchase of the instance, newest first, with counts per status',
    description:
      '`q` finds organizations like the admin organizations list (at most 100 organizations). A BILLING purchase is refunded at the payment provider.',
  })
  @ApiQueryParams(salesPurchaseQuerySchema)
  @ApiResponse({ status: 200, schema: SALES_PURCHASE_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401)
  async purchases(
    @Query(new ZodValidationPipe(salesPurchaseQuerySchema)) query: SalesPurchaseQuery,
  ): Promise<SalesPurchaseListResponse> {
    return toSalesPurchaseListResponse(
      await this.listPurchases.execute({
        status: query.status,
        productKey: query.product,
        query: query.q,
        from: query.from,
        to: query.to,
        before: query.cursor,
        limit: query.limit,
      }),
    );
  }
}
