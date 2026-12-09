import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  RuntimeRoute,
  ZodValidationPipe,
  RUNTIME_AREAS,
  ApiQueryParams,
  ApiErrorCodes,
  pageOf,
  type Page,
} from '@pilo/http';
import { BrowseCatalog } from '../../application/browse-catalog.js';
import { PRODUCT_KEY_EXAMPLE, CATALOG_ERROR_CODES } from './catalog.constants.js';
import { toCatalogEntryResponse, toCatalogHttpError } from './catalog.mapper.js';
import {
  browseCatalogQuerySchema,
  listCatalogQuerySchema,
  CATALOG_ENTRY_OPENAPI,
  CATALOG_LIST_OPENAPI,
} from './catalog.schemas.js';
import type {
  BrowseCatalogQuery,
  ListCatalogQuery,
  CatalogEntryResponse,
} from './catalog.types.js';

// Reading the catalog for a pricing page: machine to machine (API key), no person, no
// organization state. The caller decides the market; the locale never changes prices.
@ApiTags('Catalog')
@RuntimeRoute(RUNTIME_AREAS.catalog)
@Controller('catalog/products')
export class CatalogController {
  constructor(@Inject(BrowseCatalog) private readonly browse: BrowseCatalog) {}

  @Get()
  @ApiOperation({
    operationId: 'catalog.listProducts',
    summary: 'Active products available on a market, described in a locale',
    description:
      'Prices resolve per cadence: the market price, else the default price in the market currency. Products without any resolved price are left out.',
  })
  @ApiQueryParams(listCatalogQuerySchema)
  @ApiResponse({ status: 200, schema: CATALOG_LIST_OPENAPI })
  @ApiErrorCodes({
    400: [CATALOG_ERROR_CODES.invalidRequest],
    401: [],
    403: [],
    404: [CATALOG_ERROR_CODES.marketNotFound],
  })
  async list(
    @Query(new ZodValidationPipe(listCatalogQuerySchema)) query: ListCatalogQuery,
  ): Promise<Page<CatalogEntryResponse>> {
    try {
      const entries = await this.browse.list({ locale: query.locale, marketKey: query.market });
      return pageOf(entries.map(toCatalogEntryResponse), query, (item) => item.key);
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Get(':key')
  @ApiOperation({
    operationId: 'catalog.getProduct',
    summary: 'One product as available on a market, described in a locale',
  })
  @ApiParam({ name: 'key', type: String, example: PRODUCT_KEY_EXAMPLE })
  @ApiQueryParams(browseCatalogQuerySchema)
  @ApiResponse({ status: 200, schema: CATALOG_ENTRY_OPENAPI })
  @ApiErrorCodes({
    400: [CATALOG_ERROR_CODES.invalidRequest],
    401: [],
    403: [],
    404: [CATALOG_ERROR_CODES.marketNotFound, CATALOG_ERROR_CODES.productNotFound],
  })
  async get(
    @Param('key') productKey: string,
    @Query(new ZodValidationPipe(browseCatalogQuerySchema)) query: BrowseCatalogQuery,
  ): Promise<CatalogEntryResponse> {
    try {
      return toCatalogEntryResponse(
        await this.browse.get({ productKey, locale: query.locale, marketKey: query.market }),
      );
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }
}
