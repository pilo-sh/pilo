import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  ApiErrorResponses,
  RuntimeRoute,
  ZodValidationPipe,
  RUNTIME_AREAS,
} from '@pilo-platform/http';
import { BrowseCatalog } from '../../application/browse-catalog.js';
import { LOCALE_EXAMPLE, MARKET_KEY_EXAMPLE, OFFER_KEY_EXAMPLE } from './catalog.constants.js';
import { toCatalogEntryResponse, toCatalogHttpError } from './catalog.mapper.js';
import {
  browseCatalogQuerySchema,
  CATALOG_ENTRY_OPENAPI,
  CATALOG_LIST_OPENAPI,
} from './catalog.schemas.js';
import type { BrowseCatalogQuery, CatalogEntryResponse } from './catalog.types.js';

// Reading the catalog for a pricing page: machine to machine (API key), no person, no
// organization state. The caller decides the market; the locale never changes prices.
@ApiTags('Catalog')
@RuntimeRoute(RUNTIME_AREAS.catalog)
@Controller('catalog/offers')
export class CatalogController {
  constructor(@Inject(BrowseCatalog) private readonly browse: BrowseCatalog) {}

  @Get()
  @ApiOperation({
    summary: 'Active offers available on a market, described in a locale',
    description:
      'Prices resolve per cadence: the market price, else the default price in the market currency. Offers without any resolved price are left out.',
  })
  @ApiQuery({ name: 'locale', required: false, example: LOCALE_EXAMPLE })
  @ApiQuery({ name: 'market', required: false, example: MARKET_KEY_EXAMPLE })
  @ApiResponse({ status: 200, schema: CATALOG_LIST_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async list(
    @Query(new ZodValidationPipe(browseCatalogQuerySchema)) query: BrowseCatalogQuery,
  ): Promise<{ items: CatalogEntryResponse[] }> {
    try {
      const entries = await this.browse.list({ locale: query.locale, marketKey: query.market });
      return { items: entries.map(toCatalogEntryResponse) };
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Get(':key')
  @ApiOperation({ summary: 'One offer as available on a market, described in a locale' })
  @ApiParam({ name: 'key', type: String, example: OFFER_KEY_EXAMPLE })
  @ApiQuery({ name: 'locale', required: false, example: LOCALE_EXAMPLE })
  @ApiQuery({ name: 'market', required: false, example: MARKET_KEY_EXAMPLE })
  @ApiResponse({ status: 200, schema: CATALOG_ENTRY_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async get(
    @Param('key') offerKey: string,
    @Query(new ZodValidationPipe(browseCatalogQuerySchema)) query: BrowseCatalogQuery,
  ): Promise<CatalogEntryResponse> {
    try {
      return toCatalogEntryResponse(
        await this.browse.get({ offerKey, locale: query.locale, marketKey: query.market }),
      );
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }
}
