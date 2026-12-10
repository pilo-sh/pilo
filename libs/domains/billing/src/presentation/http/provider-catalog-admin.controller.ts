import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import {
  AdminAlsoRequires,
  AdminRoute,
  ApiErrorResponses,
  ApiQueryParams,
  ZodValidationPipe,
  ADMIN_AREAS,
  invalidCursor,
  pageRequest,
  pageResponse,
  type Page,
} from '@pilo/http';
import { ImportProviderCatalog } from '../../application/import-provider-catalog.js';
import { ListProviderCatalog } from '../../application/list-provider-catalog.js';
import { ProductTaxCodes } from '../../application/product-tax-codes.js';
import { PublishCatalogPrices } from '../../application/publish-catalog-prices.js';
import { TaxHandlingSettings } from '../../application/tax-handling.js';
import { CATALOG_PRICE_ID_EXAMPLE, PRODUCT_ID_EXAMPLE } from './billing.constants.js';
import {
  toBillingHttpError,
  toImportReportResponse,
  toPriceMappingResponse,
  toProviderCatalogProductResponse,
  toProductTaxCodesResponse,
  toPublicationReportResponse,
  toTaxHandlingResponse,
} from './billing.mapper.js';
import {
  IMPORT_PROVIDER_CATALOG_OPENAPI,
  IMPORT_REPORT_OPENAPI,
  importProviderCatalogSchema,
  PROVIDER_CATALOG_OPENAPI,
  providerCatalogQuerySchema,
  PRICE_MAPPING_RESPONSE_OPENAPI,
  PRODUCT_TAX_CODES_OPENAPI,
  PUBLICATION_REPORT_OPENAPI,
  PUBLISH_PRICES_OPENAPI,
  publishPricesSchema,
  SET_PRODUCT_TAX_CODE_OPENAPI,
  SET_TAX_HANDLING_OPENAPI,
  setProductTaxCodeSchema,
  setTaxHandlingSchema,
  TAX_HANDLING_RESPONSE_OPENAPI,
} from './billing.schemas.js';
import type {
  ImportProviderCatalogBody,
  ImportReportResponse,
  ProviderCatalogProductResponse,
  ProviderCatalogQuery,
  PriceMappingResponse,
  ProductTaxCodesResponse,
  PublicationReportResponse,
  PublishPricesBody,
  SetProductTaxCodeBody,
  SetTaxHandlingBody,
  TaxHandlingResponse,
} from './billing.types.js';

// What Pilo holds at the provider for the catalog (#437, ADR-023): the products and prices it
// publishes there, how the active configuration handles tax, and the product tax codes.
@AdminRoute(ADMIN_AREAS.billing)
@Controller('admin/billing')
export class ProviderCatalogAdminController {
  constructor(
    @Inject(PublishCatalogPrices) private readonly publish: PublishCatalogPrices,
    @Inject(TaxHandlingSettings) private readonly tax: TaxHandlingSettings,
    @Inject(ProductTaxCodes) private readonly taxCodes: ProductTaxCodes,
    @Inject(ListProviderCatalog) private readonly listCatalog: ListProviderCatalog,
    @Inject(ImportProviderCatalog) private readonly importCatalog: ImportProviderCatalog,
  ) {}

  @Post('prices/publish')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Publish every active catalog price to the provider, or one product’s',
    description:
      'In one action: each active price of an active product that Pilo has not published yet gets its product and price at the provider of the active configuration, and its mapping. Each price answers its own outcome: `PUBLISHED`, `UNCHANGED` (already published), `SKIPPED` (`LINKED_MANUALLY`: the admin linked a price by hand, left as it is) or `FAILED` with the error publishing it alone would answer; the others go on. A key lacking rights (`PROVIDER_CREDENTIALS_INSUFFICIENT`) or a provider out of reach (`PROVIDER_UNAVAILABLE`) stops the batch; repeating it completes it.',
  })
  @ApiBody({ schema: PUBLISH_PRICES_OPENAPI })
  @ApiResponse({ status: 200, schema: PUBLICATION_REPORT_OPENAPI })
  @ApiErrorResponses(400, 401, 404, 409, 422, 502)
  async publishPrices(
    @Body(new ZodValidationPipe(publishPricesSchema)) body: PublishPricesBody,
  ): Promise<PublicationReportResponse> {
    try {
      return toPublicationReportResponse(await this.publish.all(body));
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }

  @Post('prices/:catalogPriceId/publish')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Publish a catalog price to the provider',
    description:
      "Pilo creates the provider's product (one per catalog product) and price itself, marks them as its own with the catalog ids, and records the mapping after the comparison a manual link goes through (`PRICE_MISMATCH`). No id is copied by hand. Repeating it changes nothing, and after an attempt that stopped halfway it finds the provider objects again instead of creating others. Refused for a price or product that is not active (`PRICE_NOT_PUBLISHABLE`, `INACTIVE`), for a price the admin linked by hand (`LINKED_MANUALLY`: remove the link first), for a price the provider cannot represent (`PRICE_NOT_REPRESENTABLE`, `details.field`), without a product tax code the provider accepts as merchant of record (`PRODUCT_TAX_CODE_REQUIRED`), when the key may not write products or prices (`PROVIDER_CREDENTIALS_INSUFFICIENT`, `details.permissions`), or when the provider holds another object under the id Pilo derives (`PROVIDER_OBJECT_CONFLICT`).",
  })
  @ApiParam({ name: 'catalogPriceId', type: String, example: CATALOG_PRICE_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: PRICE_MAPPING_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 404, 409, 422, 502)
  async publishPrice(
    @Param('catalogPriceId') catalogPriceId: string,
  ): Promise<PriceMappingResponse> {
    try {
      return toPriceMappingResponse(await this.publish.price({ catalogPriceId }));
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }

  @Get('provider-catalog')
  @ApiOperation({
    summary: 'What the provider of the active configuration already sells',
    description:
      'For an account that sold with the provider before Pilo: its products with their prices, read from the provider now, newest first, whoever made them. Read only. Each price says what the catalog knows of it (`status`, `linkedTo`) and whether it can be imported, with the `reason` when it cannot: a price is importable only when a catalog price can say exactly the same thing. Each product of a page costs one call to the provider, made one after the other. Errors: `400 INVALID_REQUEST` (a `limit` out of range, a `cursor` that is not a place of this list), `409 BILLING_NOT_CONFIGURED` (no provider connected), `422 PROVIDER_CREDENTIALS_INSUFFICIENT` (the key may not read products or prices, `details.permissions`), `422 PROVIDER_CREDENTIALS_REJECTED` (a revoked key), `502 PROVIDER_UNAVAILABLE`.',
  })
  @ApiQueryParams(providerCatalogQuerySchema)
  @ApiResponse({ status: 200, schema: PROVIDER_CATALOG_OPENAPI })
  @ApiErrorResponses(400, 401, 409, 422, 502)
  async providerCatalog(
    @Query(new ZodValidationPipe(providerCatalogQuerySchema)) query: ProviderCatalogQuery,
  ): Promise<Page<ProviderCatalogProductResponse>> {
    const { limit, after } = pageRequest(query);
    // The place in the provider's own list: the last product of the previous page.
    if (after !== undefined && (!('key' in after) || after.key.length !== 1)) {
      throw invalidCursor();
    }
    try {
      const page = await this.listCatalog.execute({
        limit: query.limit === undefined ? undefined : limit,
        after: after?.key[0] ?? null,
      });
      return pageResponse(
        { items: page.items, next: page.next === null ? null : [page.next] },
        toProviderCatalogProductResponse,
      );
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }

  @Post('provider-catalog/import')
  @HttpCode(200)
  // It creates catalog products and prices: the catalog's write scope is required too.
  @AdminAlsoRequires(ADMIN_AREAS.catalog.write)
  @ApiOperation({
    summary: 'Import provider prices into the catalog, already mapped',
    description:
      'For each selected price of the provider (50 at most): the catalog product of its provider product is found or created, a catalog price that says the same thing is added to it, and the mapping is recorded after the comparison every mapping goes through. No id is copied by hand. Requires `admin.catalog.write` beside `admin.billing.configure`. A created product is **not offered** and has no entitlement, group nor translation: the admin completes and activates it; its key (from `productKey`, else from the provider’s name) and its `kind` never change afterwards. The provider’s objects stay the admin’s: the mapping is `MANUAL`, and Pilo never renames, withdraws nor replaces them. Each price answers its own outcome: `IMPORTED`, `UNCHANGED` (mapped already: nothing is created twice), `SKIPPED` (not importable, `reason`) or `FAILED` with an `error` (`PROVIDER_PRICE_NOT_FOUND`, `PRICE_MISMATCH` when the price changed at the provider meanwhile, `PRICE_TAX_BEHAVIOR_MISMATCH` under a tax handling, `CATALOG_ENTRY_REFUSED` with `details.reason`: `PRODUCT_KEY_TAKEN`, `PRODUCT_INVALID`, `MARKET_NOT_FOUND`, `PRICE_CADENCE_TAKEN`, `PRICE_INVALID`, `PRODUCT_NOT_FOUND`); nothing of a failed price is left in the catalog, and the others go on. A key lacking rights (`PROVIDER_CREDENTIALS_INSUFFICIENT`) or a provider out of reach (`PROVIDER_UNAVAILABLE`) stops the request; what was imported stays, and repeating it completes it. A valid tax code of the provider product becomes the catalog product’s own product tax code when it has none. Errors of the request: `400 INVALID_REQUEST` (not a selection, or more than 50 prices), `403 INSUFFICIENT_SCOPE` (either scope missing), `409 BILLING_NOT_CONFIGURED`, `422 PROVIDER_CREDENTIALS_INSUFFICIENT` (`details.permissions`), `422 PROVIDER_CREDENTIALS_REJECTED`, `502 PROVIDER_UNAVAILABLE`.',
  })
  @ApiBody({ schema: IMPORT_PROVIDER_CATALOG_OPENAPI })
  @ApiResponse({ status: 200, schema: IMPORT_REPORT_OPENAPI })
  @ApiErrorResponses(400, 401, 409, 422, 502)
  async importProviderCatalog(
    @Body(new ZodValidationPipe(importProviderCatalogSchema)) body: ImportProviderCatalogBody,
  ): Promise<ImportReportResponse> {
    try {
      return toImportReportResponse(await this.importCatalog.execute(body));
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }

  @Get('tax')
  @ApiOperation({
    summary: 'How the active configuration handles tax, and what the provider says of it',
    description:
      '`provider.state` is asked of the provider now; a provider out of reach, or a key that may not read it, answers `UNKNOWN`, never an error. `conflictingPriceIds` lists the mapped prices that carry another tax behaviour than the setting requires.',
  })
  @ApiResponse({ status: 200, schema: TAX_HANDLING_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 409)
  async taxHandling(): Promise<TaxHandlingResponse> {
    try {
      return toTaxHandlingResponse(await this.tax.get());
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }

  @Put('tax')
  @ApiOperation({
    summary: 'Choose how the active configuration handles tax on new checkouts',
    description:
      'New checkouts only: a subscription keeps what its own checkout asked of the provider. With `provider_tax`, the provider is asked first whether tax is set up on the account, and the setting is refused when it is not (`TAX_NOT_CONFIGURED_AT_PROVIDER`, `details.missing`), or when the key may not read it (`PROVIDER_CREDENTIALS_INSUFFICIENT`). With `merchant_of_record`, every product Pilo published must carry a tax code the provider accepts (`PRODUCT_TAX_CODE_REQUIRED`). Mapped prices that carry another tax behaviour refuse the change (`TAX_BEHAVIOR_CONFLICT`, `details.catalogPriceIds`) unless `republish` is true: each then gets a provider price Pilo creates with the new behaviour, and the price it replaces keeps serving the subscriptions billed with it.',
  })
  @ApiBody({ schema: SET_TAX_HANDLING_OPENAPI })
  @ApiResponse({ status: 200, schema: TAX_HANDLING_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 409, 422, 502)
  async putTaxHandling(
    @Body(new ZodValidationPipe(setTaxHandlingSchema)) body: SetTaxHandlingBody,
  ): Promise<TaxHandlingResponse> {
    try {
      return toTaxHandlingResponse(await this.tax.set(body));
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }

  @Get('product-tax-codes')
  @ApiOperation({
    summary: "The product tax codes given to the active configuration's provider",
    description:
      'The default of the application, the products that have their own, and the codes Pilo knows for the provider.',
  })
  @ApiResponse({ status: 200, schema: PRODUCT_TAX_CODES_OPENAPI })
  @ApiErrorResponses(401, 409)
  async productTaxCodes(): Promise<ProductTaxCodesResponse> {
    try {
      return toProductTaxCodesResponse(await this.taxCodes.get());
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }

  @Put('product-tax-codes/default')
  @ApiOperation({
    summary: "Set the application's default product tax code",
    description:
      'A code the provider cannot take is refused (`PRODUCT_TAX_CODE_INVALID`); with the provider as merchant of record, one that would leave a published product without an eligible code too (`PRODUCT_TAX_CODE_REQUIRED`). The products Pilo published follow.',
  })
  @ApiBody({ schema: SET_PRODUCT_TAX_CODE_OPENAPI })
  @ApiResponse({ status: 200, schema: PRODUCT_TAX_CODES_OPENAPI })
  @ApiErrorResponses(400, 401, 409, 422)
  async putDefaultTaxCode(
    @Body(new ZodValidationPipe(setProductTaxCodeSchema)) body: SetProductTaxCodeBody,
  ): Promise<ProductTaxCodesResponse> {
    try {
      return toProductTaxCodesResponse(await this.taxCodes.setDefault(body));
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }

  @Put('product-tax-codes/products/:productId')
  @ApiOperation({
    summary: "Set a catalog product's own product tax code",
    description: 'null removes it: the default applies again. The published product follows.',
  })
  @ApiParam({ name: 'productId', type: String, example: PRODUCT_ID_EXAMPLE })
  @ApiBody({ schema: SET_PRODUCT_TAX_CODE_OPENAPI })
  @ApiResponse({ status: 200, schema: PRODUCT_TAX_CODES_OPENAPI })
  @ApiErrorResponses(400, 401, 404, 409, 422)
  async putProductTaxCode(
    @Param('productId') productId: string,
    @Body(new ZodValidationPipe(setProductTaxCodeSchema)) body: SetProductTaxCodeBody,
  ): Promise<ProductTaxCodesResponse> {
    try {
      return toProductTaxCodesResponse(await this.taxCodes.setForProduct({ productId, ...body }));
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }
}
