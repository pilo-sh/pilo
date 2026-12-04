import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import {
  AdminRoute,
  AdminScope,
  ApiErrorResponses,
  ZodValidationPipe,
  ADMIN_AREAS,
} from '@pilo/http';
import { AddPrice } from '../../application/add-price.js';
import { CreateProduct } from '../../application/create-product.js';
import { DeleteProduct } from '../../application/delete-product.js';
import { GetCatalogSettings } from '../../application/get-catalog-settings.js';
import { GetProduct } from '../../application/get-product.js';
import { GetProductCustomers } from '../../application/get-product-customers.js';
import { ListProducts } from '../../application/list-products.js';
import { MigrateRevision } from '../../application/migrate-revision.js';
import { PreviewRevisionMigration } from '../../application/preview-revision-migration.js';
import { PublishRevision } from '../../application/publish-revision.js';
import { UpdatePrice } from '../../application/update-price.js';
import { UpdateCatalogSettings } from '../../application/update-catalog-settings.js';
import { UpdateProduct } from '../../application/update-product.js';
import { PRODUCT_KEY_EXAMPLE, PRICE_ID_EXAMPLE } from './catalog.constants.js';
import {
  assertId,
  toCatalogHttpError,
  toCatalogSettingsResponse,
  toMigrationPreviewResponse,
  toMigrationResponse,
  toProductCustomersResponse,
  toProductResponse,
  toPriceResponse,
  toRevisionResponse,
} from './catalog.mapper.js';
import {
  ADD_PRICE_OPENAPI,
  addPriceSchema,
  CATALOG_SETTINGS_OPENAPI,
  CATALOG_SETTINGS_RESPONSE_OPENAPI,
  catalogSettingsSchema,
  CREATE_PRODUCT_OPENAPI,
  createProductSchema,
  MIGRATE_REVISION_OPENAPI,
  MIGRATION_PREVIEW_RESPONSE_OPENAPI,
  MIGRATION_RESPONSE_OPENAPI,
  migrateRevisionSchema,
  PRODUCT_CUSTOMERS_RESPONSE_OPENAPI,
  PRODUCT_LIST_RESPONSE_OPENAPI,
  PRODUCT_RESPONSE_OPENAPI,
  PRICE_RESPONSE_OPENAPI,
  PUBLISH_REVISION_OPENAPI,
  publishRevisionSchema,
  REVISION_RESPONSE_OPENAPI,
  UPDATE_PRICE_OPENAPI,
  updatePriceSchema,
  UPDATE_PRODUCT_OPENAPI,
  updateProductSchema,
} from './catalog.schemas.js';
import type {
  AddPriceBody,
  CatalogSettingsBody,
  CatalogSettingsResponse,
  CreateProductBody,
  MigrateRevisionBody,
  MigrationPreviewResponse,
  MigrationResponse,
  ProductCustomersResponse,
  ProductResponse,
  PriceResponse,
  PublishRevisionBody,
  RevisionResponse,
  UpdatePriceBody,
  UpdateProductBody,
} from './catalog.types.js';

// The instance's catalog (ADR-008, docs/CATALOG.md): products and revisions, prices, settings.
@AdminRoute(ADMIN_AREAS.catalog)
@Controller('admin/catalog')
export class CatalogAdminController {
  constructor(
    @Inject(CreateProduct) private readonly createProduct: CreateProduct,
    @Inject(ListProducts) private readonly listProducts: ListProducts,
    @Inject(GetProduct) private readonly getProduct: GetProduct,
    @Inject(GetProductCustomers) private readonly getProductCustomers: GetProductCustomers,
    @Inject(UpdateProduct) private readonly updateProduct: UpdateProduct,
    @Inject(DeleteProduct) private readonly deleteProduct: DeleteProduct,
    @Inject(PublishRevision) private readonly publishRevision: PublishRevision,
    @Inject(MigrateRevision) private readonly migrateRevision: MigrateRevision,
    @Inject(PreviewRevisionMigration)
    private readonly previewMigration: PreviewRevisionMigration,
    @Inject(AddPrice) private readonly addPrice: AddPrice,
    @Inject(UpdatePrice) private readonly updatePrice: UpdatePrice,
    @Inject(GetCatalogSettings) private readonly getSettings: GetCatalogSettings,
    @Inject(UpdateCatalogSettings) private readonly updateSettings: UpdateCatalogSettings,
  ) {}

  @Post('products')
  @HttpCode(201)
  @ApiOperation({ summary: 'Create a product (plan or add-on) with its first revision' })
  @ApiBody({ schema: CREATE_PRODUCT_OPENAPI })
  @ApiResponse({ status: 201, schema: PRODUCT_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 409)
  async create(
    @Body(new ZodValidationPipe(createProductSchema)) body: CreateProductBody,
  ): Promise<ProductResponse> {
    try {
      return toProductResponse(await this.createProduct.execute(body));
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Get('products')
  @ApiOperation({ summary: 'List products with their revisions and prices' })
  @ApiResponse({ status: 200, schema: PRODUCT_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  async list(): Promise<{ items: ProductResponse[] }> {
    return { items: (await this.listProducts.execute()).map(toProductResponse) };
  }

  @Get('products/:key')
  @ApiOperation({ summary: 'A product with its revisions and prices' })
  @ApiParam({ name: 'key', type: String, example: PRODUCT_KEY_EXAMPLE })
  @ApiResponse({ status: 200, schema: PRODUCT_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 404)
  async get(@Param('key') productKey: string): Promise<ProductResponse> {
    try {
      return toProductResponse(await this.getProduct.execute({ productKey }));
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Get('products/:key/customers')
  @ApiOperation({
    summary: 'Who holds a product now, by revision and by price',
    description:
      'Live subscriptions (not ended) and completed purchases across organizations: subscribers per price, customers per revision, and the subscriptions already scheduled to move to each revision. Every revision and price of the product is listed, held or not.',
  })
  @ApiParam({ name: 'key', type: String, example: PRODUCT_KEY_EXAMPLE })
  @ApiResponse({ status: 200, schema: PRODUCT_CUSTOMERS_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 404)
  async customers(@Param('key') productKey: string): Promise<ProductCustomersResponse> {
    try {
      return toProductCustomersResponse(await this.getProductCustomers.execute({ productKey }));
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Patch('products/:key')
  @ApiOperation({ summary: 'Rename a product or stop offering it (existing customers keep it)' })
  @ApiParam({ name: 'key', type: String, example: PRODUCT_KEY_EXAMPLE })
  @ApiBody({ schema: UPDATE_PRODUCT_OPENAPI })
  @ApiResponse({ status: 200, schema: PRODUCT_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async update(
    @Param('key') productKey: string,
    @Body(new ZodValidationPipe(updateProductSchema)) body: UpdateProductBody,
  ): Promise<ProductResponse> {
    try {
      await this.updateProduct.execute({ productKey, ...body });
      return toProductResponse(await this.getProduct.execute({ productKey }));
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Delete('products/:key')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Delete a product never sold (`PRODUCT_IN_USE` otherwise: deactivate it)',
  })
  @ApiParam({ name: 'key', type: String, example: PRODUCT_KEY_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Product deleted.' })
  @ApiErrorResponses(401, 404, 409)
  async delete(@Param('key') productKey: string): Promise<void> {
    try {
      await this.deleteProduct.execute({ productKey });
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Post('products/:key/revisions')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Publish a new revision of a product',
    description:
      'Producted to new customers; existing customers keep their revision until migrated.',
  })
  @ApiParam({ name: 'key', type: String, example: PRODUCT_KEY_EXAMPLE })
  @ApiBody({ schema: PUBLISH_REVISION_OPENAPI })
  @ApiResponse({ status: 201, schema: REVISION_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async publish(
    @Param('key') productKey: string,
    @Body(new ZodValidationPipe(publishRevisionSchema)) body: PublishRevisionBody,
  ): Promise<RevisionResponse> {
    try {
      return toRevisionResponse(await this.publishRevision.execute({ productKey, ...body }));
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Post('products/:key/revisions/:number/migrate')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Move existing customers of some revisions to this one',
    description:
      'Immediately (allocation differential: never extra credits) or at the end of each subscription period. One-time purchases move only with IMMEDIATE.',
  })
  @ApiParam({ name: 'key', type: String, example: PRODUCT_KEY_EXAMPLE })
  @ApiParam({ name: 'number', type: Number, example: 2 })
  @ApiBody({ schema: MIGRATE_REVISION_OPENAPI })
  @ApiResponse({ status: 200, schema: MIGRATION_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async migrate(
    @Param('key') productKey: string,
    @Param('number', ParseIntPipe) toRevision: number,
    @Body(new ZodValidationPipe(migrateRevisionSchema)) body: MigrateRevisionBody,
  ): Promise<MigrationResponse> {
    try {
      return toMigrationResponse(
        await this.migrateRevision.execute({ productKey, toRevision, ...body }),
      );
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Post('products/:key/revisions/:number/migrate/preview')
  @HttpCode(200)
  @AdminScope(ADMIN_AREAS.catalog.read)
  @ApiOperation({
    summary: 'Preview a revision migration: who moves, from which revision, what changes',
    description:
      'The same body as migrate; nothing is written. The subscriptions and purchases migrate would move now, with their organization, source revision, price, quantity and effective date (at most 1 000, the counts stay exact), and per source revision the entitlements and allocations that differ from the target.',
  })
  @ApiParam({ name: 'key', type: String, example: PRODUCT_KEY_EXAMPLE })
  @ApiParam({ name: 'number', type: Number, example: 2 })
  @ApiBody({ schema: MIGRATE_REVISION_OPENAPI })
  @ApiResponse({ status: 200, schema: MIGRATION_PREVIEW_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async previewMigrate(
    @Param('key') productKey: string,
    @Param('number', ParseIntPipe) toRevision: number,
    @Body(new ZodValidationPipe(migrateRevisionSchema)) body: MigrateRevisionBody,
  ): Promise<MigrationPreviewResponse> {
    try {
      return toMigrationPreviewResponse(
        await this.previewMigration.execute({ productKey, toRevision, ...body }),
      );
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Post('products/:key/prices')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Add a price to a product',
    description:
      'Catalog data (no payment). Prices are immutable: add a new one and deactivate the old one.',
  })
  @ApiParam({ name: 'key', type: String, example: PRODUCT_KEY_EXAMPLE })
  @ApiBody({ schema: ADD_PRICE_OPENAPI })
  @ApiResponse({ status: 201, schema: PRICE_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async price(
    @Param('key') productKey: string,
    @Body(new ZodValidationPipe(addPriceSchema)) body: AddPriceBody,
  ): Promise<PriceResponse> {
    try {
      return toPriceResponse(await this.addPrice.execute({ productKey, ...body }));
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Patch('prices/:id')
  @ApiOperation({
    summary: 'Offer or withdraw a price, or replace its metadata',
    description: 'Existing subscriptions keep a withdrawn price. The amount never changes.',
  })
  @ApiParam({ name: 'id', type: String, example: PRICE_ID_EXAMPLE })
  @ApiBody({ schema: UPDATE_PRICE_OPENAPI })
  @ApiResponse({ status: 200, schema: PRICE_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async setActive(
    @Param('id') priceId: string,
    @Body(new ZodValidationPipe(updatePriceSchema)) body: UpdatePriceBody,
  ): Promise<PriceResponse> {
    assertId('price', priceId);
    try {
      return toPriceResponse(await this.updatePrice.execute({ priceId, ...body }));
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Get('settings')
  @ApiOperation({ summary: 'Catalog settings: default plan and plan transition policies' })
  @ApiResponse({ status: 200, schema: CATALOG_SETTINGS_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  async settings(): Promise<CatalogSettingsResponse> {
    return toCatalogSettingsResponse(await this.getSettings.execute());
  }

  @Put('settings')
  @ApiOperation({ summary: 'Change the catalog settings (fields left out keep their value)' })
  @ApiBody({ schema: CATALOG_SETTINGS_OPENAPI })
  @ApiResponse({ status: 200, schema: CATALOG_SETTINGS_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async putSettings(
    @Body(new ZodValidationPipe(catalogSettingsSchema)) body: CatalogSettingsBody,
  ): Promise<CatalogSettingsResponse> {
    try {
      return toCatalogSettingsResponse(await this.updateSettings.execute(body));
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }
}
