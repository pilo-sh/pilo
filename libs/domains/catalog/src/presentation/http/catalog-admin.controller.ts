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
import { ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  AdminRoute,
  ApiErrorResponses,
  ZodValidationPipe,
  ADMIN_AREAS,
} from '@pilo-platform/http';
import { AddPrice } from '../../application/add-price.js';
import { CreateOffer } from '../../application/create-offer.js';
import { DeleteOffer } from '../../application/delete-offer.js';
import { GetCatalogSettings } from '../../application/get-catalog-settings.js';
import { GetOffer } from '../../application/get-offer.js';
import { ListOffers } from '../../application/list-offers.js';
import { MigrateRevision } from '../../application/migrate-revision.js';
import { PublishRevision } from '../../application/publish-revision.js';
import { SetPriceActive } from '../../application/set-price-active.js';
import { UpdateCatalogSettings } from '../../application/update-catalog-settings.js';
import { UpdateOffer } from '../../application/update-offer.js';
import { OFFER_KEY_EXAMPLE, PRICE_ID_EXAMPLE } from './catalog.constants.js';
import {
  assertId,
  toCatalogHttpError,
  toCatalogSettingsResponse,
  toMigrationResponse,
  toOfferResponse,
  toPriceResponse,
  toRevisionResponse,
} from './catalog.mapper.js';
import {
  ADD_PRICE_OPENAPI,
  addPriceSchema,
  CATALOG_SETTINGS_OPENAPI,
  CATALOG_SETTINGS_RESPONSE_OPENAPI,
  catalogSettingsSchema,
  CREATE_OFFER_OPENAPI,
  createOfferSchema,
  MIGRATE_REVISION_OPENAPI,
  MIGRATION_RESPONSE_OPENAPI,
  migrateRevisionSchema,
  OFFER_LIST_RESPONSE_OPENAPI,
  OFFER_RESPONSE_OPENAPI,
  PRICE_RESPONSE_OPENAPI,
  PUBLISH_REVISION_OPENAPI,
  publishRevisionSchema,
  REVISION_RESPONSE_OPENAPI,
  SET_PRICE_ACTIVE_OPENAPI,
  setPriceActiveSchema,
  UPDATE_OFFER_OPENAPI,
  updateOfferSchema,
} from './catalog.schemas.js';
import type {
  AddPriceBody,
  CatalogSettingsBody,
  CatalogSettingsResponse,
  CreateOfferBody,
  MigrateRevisionBody,
  MigrationResponse,
  OfferResponse,
  PriceResponse,
  PublishRevisionBody,
  RevisionResponse,
  SetPriceActiveBody,
  UpdateOfferBody,
} from './catalog.types.js';

// The instance's catalog (ADR-008, docs/CATALOG.md): offers and revisions, prices, settings.
@ApiTags('Admin · Catalog')
@AdminRoute(ADMIN_AREAS.catalog)
@Controller('admin/catalog')
export class CatalogAdminController {
  constructor(
    @Inject(CreateOffer) private readonly createOffer: CreateOffer,
    @Inject(ListOffers) private readonly listOffers: ListOffers,
    @Inject(GetOffer) private readonly getOffer: GetOffer,
    @Inject(UpdateOffer) private readonly updateOffer: UpdateOffer,
    @Inject(DeleteOffer) private readonly deleteOffer: DeleteOffer,
    @Inject(PublishRevision) private readonly publishRevision: PublishRevision,
    @Inject(MigrateRevision) private readonly migrateRevision: MigrateRevision,
    @Inject(AddPrice) private readonly addPrice: AddPrice,
    @Inject(SetPriceActive) private readonly setPriceActive: SetPriceActive,
    @Inject(GetCatalogSettings) private readonly getSettings: GetCatalogSettings,
    @Inject(UpdateCatalogSettings) private readonly updateSettings: UpdateCatalogSettings,
  ) {}

  @Post('offers')
  @HttpCode(201)
  @ApiOperation({ summary: 'Create an offer (plan or add-on) with its first revision' })
  @ApiBody({ schema: CREATE_OFFER_OPENAPI })
  @ApiResponse({ status: 201, schema: OFFER_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 409)
  async create(
    @Body(new ZodValidationPipe(createOfferSchema)) body: CreateOfferBody,
  ): Promise<OfferResponse> {
    try {
      return toOfferResponse(await this.createOffer.execute(body));
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Get('offers')
  @ApiOperation({ summary: 'List offers with their revisions and prices' })
  @ApiResponse({ status: 200, schema: OFFER_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  async list(): Promise<{ items: OfferResponse[] }> {
    return { items: (await this.listOffers.execute()).map(toOfferResponse) };
  }

  @Get('offers/:key')
  @ApiOperation({ summary: 'An offer with its revisions and prices' })
  @ApiParam({ name: 'key', type: String, example: OFFER_KEY_EXAMPLE })
  @ApiResponse({ status: 200, schema: OFFER_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 404)
  async get(@Param('key') offerKey: string): Promise<OfferResponse> {
    try {
      return toOfferResponse(await this.getOffer.execute({ offerKey }));
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Patch('offers/:key')
  @ApiOperation({ summary: 'Rename an offer or stop offering it (existing customers keep it)' })
  @ApiParam({ name: 'key', type: String, example: OFFER_KEY_EXAMPLE })
  @ApiBody({ schema: UPDATE_OFFER_OPENAPI })
  @ApiResponse({ status: 200, schema: OFFER_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async update(
    @Param('key') offerKey: string,
    @Body(new ZodValidationPipe(updateOfferSchema)) body: UpdateOfferBody,
  ): Promise<OfferResponse> {
    try {
      await this.updateOffer.execute({ offerKey, ...body });
      return toOfferResponse(await this.getOffer.execute({ offerKey }));
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Delete('offers/:key')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete an offer never sold (`OFFER_IN_USE` otherwise: deactivate it)' })
  @ApiParam({ name: 'key', type: String, example: OFFER_KEY_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Offer deleted.' })
  @ApiErrorResponses(401, 404, 409)
  async delete(@Param('key') offerKey: string): Promise<void> {
    try {
      await this.deleteOffer.execute({ offerKey });
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Post('offers/:key/revisions')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Publish a new revision of an offer',
    description: 'Offered to new customers; existing customers keep their revision until migrated.',
  })
  @ApiParam({ name: 'key', type: String, example: OFFER_KEY_EXAMPLE })
  @ApiBody({ schema: PUBLISH_REVISION_OPENAPI })
  @ApiResponse({ status: 201, schema: REVISION_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async publish(
    @Param('key') offerKey: string,
    @Body(new ZodValidationPipe(publishRevisionSchema)) body: PublishRevisionBody,
  ): Promise<RevisionResponse> {
    try {
      return toRevisionResponse(await this.publishRevision.execute({ offerKey, ...body }));
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Post('offers/:key/revisions/:number/migrate')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Move existing customers of some revisions to this one',
    description:
      'Immediately (allocation differential: never extra credits) or at the end of each subscription period. One-time purchases move only with IMMEDIATE.',
  })
  @ApiParam({ name: 'key', type: String, example: OFFER_KEY_EXAMPLE })
  @ApiParam({ name: 'number', type: Number, example: 2 })
  @ApiBody({ schema: MIGRATE_REVISION_OPENAPI })
  @ApiResponse({ status: 200, schema: MIGRATION_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async migrate(
    @Param('key') offerKey: string,
    @Param('number', ParseIntPipe) toRevision: number,
    @Body(new ZodValidationPipe(migrateRevisionSchema)) body: MigrateRevisionBody,
  ): Promise<MigrationResponse> {
    try {
      return toMigrationResponse(
        await this.migrateRevision.execute({ offerKey, toRevision, ...body }),
      );
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Post('offers/:key/prices')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Add a price to an offer',
    description:
      'Catalog data (no payment). Prices are immutable: add a new one and deactivate the old one.',
  })
  @ApiParam({ name: 'key', type: String, example: OFFER_KEY_EXAMPLE })
  @ApiBody({ schema: ADD_PRICE_OPENAPI })
  @ApiResponse({ status: 201, schema: PRICE_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async price(
    @Param('key') offerKey: string,
    @Body(new ZodValidationPipe(addPriceSchema)) body: AddPriceBody,
  ): Promise<PriceResponse> {
    try {
      return toPriceResponse(await this.addPrice.execute({ offerKey, ...body }));
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Patch('prices/:id')
  @ApiOperation({ summary: 'Offer or withdraw a price (existing subscriptions keep it)' })
  @ApiParam({ name: 'id', type: String, example: PRICE_ID_EXAMPLE })
  @ApiBody({ schema: SET_PRICE_ACTIVE_OPENAPI })
  @ApiResponse({ status: 200, schema: PRICE_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async setActive(
    @Param('id') priceId: string,
    @Body(new ZodValidationPipe(setPriceActiveSchema)) body: SetPriceActiveBody,
  ): Promise<PriceResponse> {
    assertId('price', priceId);
    try {
      return toPriceResponse(await this.setPriceActive.execute({ priceId, ...body }));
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
