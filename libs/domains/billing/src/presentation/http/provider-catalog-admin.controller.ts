import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { AdminRoute, ApiErrorResponses, ZodValidationPipe, ADMIN_AREAS } from '@pilo/http';
import { ProductTaxCodes } from '../../application/product-tax-codes.js';
import { PublishCatalogPrices } from '../../application/publish-catalog-prices.js';
import { TaxHandlingSettings } from '../../application/tax-handling.js';
import { CATALOG_PRICE_ID_EXAMPLE, PRODUCT_ID_EXAMPLE } from './billing.constants.js';
import {
  toBillingHttpError,
  toPriceMappingResponse,
  toProductTaxCodesResponse,
  toPublicationReportResponse,
  toTaxHandlingResponse,
} from './billing.mapper.js';
import {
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
