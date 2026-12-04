import { Controller, Get, Header, Inject, Query } from '@nestjs/common';
import { ApiOperation, ApiProduces, ApiResponse } from '@nestjs/swagger';
import {
  AdminRoute,
  ADMIN_AREAS,
  ApiErrorResponses,
  CSV_CONTENT_TYPE,
  ZodValidationPipe,
  ApiQueryParams,
} from '@pilo/http';
import { ListSalesCheckouts } from '../../application/list-sales-checkouts.js';
import {
  toBillingHttpError,
  toSalesCheckoutListResponse,
  toSalesCheckoutsCsv,
} from './billing.mapper.js';
import {
  SALES_CHECKOUT_LIST_RESPONSE_OPENAPI,
  salesCheckoutExportQuerySchema,
  salesCheckoutQuerySchema,
} from './billing.schemas.js';
import type {
  SalesCheckoutExportQuery,
  SalesCheckoutListResponse,
  SalesCheckoutQuery,
} from './billing.types.js';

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

  @Get('checkouts/export')
  @Header('Content-Type', CSV_CONTENT_TYPE)
  @Header('Content-Disposition', 'attachment; filename="checkouts.csv"')
  @ApiOperation({
    summary: 'Export the checkouts the filters keep, as CSV',
    description:
      'The filters of the list, without paging: every row, newest first, never the payment URL. 422 SALES_EXPORT_TOO_LARGE beyond 10 000 rows (narrow the dates). Text that a spreadsheet would run as a formula is prefixed with an apostrophe.',
  })
  @ApiQueryParams(salesCheckoutExportQuerySchema)
  @ApiProduces('text/csv')
  @ApiResponse({ status: 200, schema: { type: 'string' } })
  @ApiErrorResponses(400, 401, 422)
  async exportCheckouts(
    @Query(new ZodValidationPipe(salesCheckoutExportQuerySchema)) query: SalesCheckoutExportQuery,
  ): Promise<string> {
    try {
      return toSalesCheckoutsCsv(
        await this.listCheckouts.export({
          status: query.status,
          query: query.q,
          from: query.from,
          to: query.to,
        }),
      );
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }
}
