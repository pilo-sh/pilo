import { Controller, Get, Header, Inject, Query } from '@nestjs/common';
import { ApiOperation, ApiProduces, ApiResponse } from '@nestjs/swagger';
import {
  ADMIN_AREAS,
  AdminRoute,
  ApiErrorResponses,
  CSV_CONTENT_TYPE,
  ZodValidationPipe,
  ApiQueryParams,
} from '@pilo/http';
import { ListSalesPurchases } from '../../application/list-sales-purchases.js';
import { ListSalesSubscriptions } from '../../application/list-sales-subscriptions.js';
import {
  toCatalogHttpError,
  toSalesPurchaseListResponse,
  toSalesPurchasesCsv,
  toSalesSubscriptionListResponse,
  toSalesSubscriptionsCsv,
} from './catalog.mapper.js';
import {
  SALES_PURCHASE_LIST_RESPONSE_OPENAPI,
  SALES_SUBSCRIPTION_LIST_RESPONSE_OPENAPI,
  salesPurchaseExportQuerySchema,
  salesPurchaseQuerySchema,
  salesSubscriptionExportQuerySchema,
  salesSubscriptionQuerySchema,
} from './catalog.schemas.js';
import type {
  SalesPurchaseExportQuery,
  SalesPurchaseListResponse,
  SalesPurchaseQuery,
  SalesSubscriptionExportQuery,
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

  @Get('subscriptions/export')
  @Header('Content-Type', CSV_CONTENT_TYPE)
  @Header('Content-Disposition', 'attachment; filename="subscriptions.csv"')
  @ApiOperation({
    summary: 'Export the subscriptions the filters keep, as CSV',
    description:
      'The filters of the list, without paging: every row, newest first. 422 SALES_EXPORT_TOO_LARGE beyond 10 000 rows (narrow the dates). Text that a spreadsheet would run as a formula is prefixed with an apostrophe.',
  })
  @ApiQueryParams(salesSubscriptionExportQuerySchema)
  @ApiProduces('text/csv')
  @ApiResponse({ status: 200, schema: { type: 'string' } })
  @ApiErrorResponses(400, 401, 422)
  async exportSubscriptions(
    @Query(new ZodValidationPipe(salesSubscriptionExportQuerySchema))
    query: SalesSubscriptionExportQuery,
  ): Promise<string> {
    try {
      return toSalesSubscriptionsCsv(
        await this.listSubscriptions.export({
          status: query.status,
          productKey: query.product,
          query: query.q,
          from: query.from,
          to: query.to,
        }),
      );
    } catch (error) {
      throw toCatalogHttpError(error);
    }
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

  @Get('purchases/export')
  @Header('Content-Type', CSV_CONTENT_TYPE)
  @Header('Content-Disposition', 'attachment; filename="purchases.csv"')
  @ApiOperation({
    summary: 'Export the purchases the filters keep, as CSV',
    description:
      'The filters of the list, without paging: every row, newest first. 422 SALES_EXPORT_TOO_LARGE beyond 10 000 rows (narrow the dates). Text that a spreadsheet would run as a formula is prefixed with an apostrophe.',
  })
  @ApiQueryParams(salesPurchaseExportQuerySchema)
  @ApiProduces('text/csv')
  @ApiResponse({ status: 200, schema: { type: 'string' } })
  @ApiErrorResponses(400, 401, 422)
  async exportPurchases(
    @Query(new ZodValidationPipe(salesPurchaseExportQuerySchema)) query: SalesPurchaseExportQuery,
  ): Promise<string> {
    try {
      return toSalesPurchasesCsv(
        await this.listPurchases.export({
          status: query.status,
          productKey: query.product,
          query: query.q,
          from: query.from,
          to: query.to,
        }),
      );
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }
}
