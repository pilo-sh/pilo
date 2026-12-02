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
import { AdminRoute, ApiErrorResponses, ZodValidationPipe, ADMIN_AREAS } from '@pilo/http';
import { CreateMarket } from '../../application/create-market.js';
import { CreateProductGroup } from '../../application/create-product-group.js';
import { DeleteProductGroup } from '../../application/delete-product-group.js';
import { DeleteProductTranslation } from '../../application/delete-product-translation.js';
import { ListMarkets } from '../../application/list-markets.js';
import { ListProductGroups } from '../../application/list-product-groups.js';
import { ListProducts } from '../../application/list-products.js';
import { PutProductTranslation } from '../../application/put-product-translation.js';
import { UpdateMarket } from '../../application/update-market.js';
import { UpdateProductGroup } from '../../application/update-product-group.js';
import type { ProductGroup } from '../../domain/product-group.js';
import {
  GROUP_KEY_EXAMPLE,
  LOCALE_EXAMPLE,
  MARKET_KEY_EXAMPLE,
  PRODUCT_KEY_EXAMPLE,
} from './catalog.constants.js';
import {
  toCatalogHttpError,
  toGroupResponse,
  toMarketResponse,
  toTranslationResponse,
} from './catalog.mapper.js';
import {
  CREATE_GROUP_OPENAPI,
  CREATE_MARKET_OPENAPI,
  createGroupSchema,
  createMarketSchema,
  GROUP_LIST_RESPONSE_OPENAPI,
  GROUP_RESPONSE_OPENAPI,
  MARKET_LIST_RESPONSE_OPENAPI,
  MARKET_RESPONSE_OPENAPI,
  TRANSLATION_OPENAPI,
  TRANSLATION_RESPONSE_OPENAPI,
  translationSchema,
  UPDATE_GROUP_OPENAPI,
  UPDATE_MARKET_OPENAPI,
  updateGroupSchema,
  updateMarketSchema,
} from './catalog.schemas.js';
import type {
  CreateGroupBody,
  CreateMarketBody,
  GroupResponse,
  MarketResponse,
  TranslationBody,
  TranslationResponse,
  UpdateGroupBody,
  UpdateMarketBody,
} from './catalog.types.js';

// How products combine (groups), where prices apply (markets) and how products are described
// (translations).
@AdminRoute(ADMIN_AREAS.catalog)
@Controller('admin/catalog')
export class CatalogStructureAdminController {
  constructor(
    @Inject(CreateProductGroup) private readonly createGroup: CreateProductGroup,
    @Inject(ListProductGroups) private readonly listGroups: ListProductGroups,
    @Inject(UpdateProductGroup) private readonly updateGroup: UpdateProductGroup,
    @Inject(DeleteProductGroup) private readonly deleteGroup: DeleteProductGroup,
    @Inject(CreateMarket) private readonly createMarket: CreateMarket,
    @Inject(ListMarkets) private readonly listMarkets: ListMarkets,
    @Inject(UpdateMarket) private readonly updateMarket: UpdateMarket,
    @Inject(PutProductTranslation) private readonly putTranslation: PutProductTranslation,
    @Inject(DeleteProductTranslation) private readonly deleteTranslation: DeleteProductTranslation,
    @Inject(ListProducts) private readonly listProducts: ListProducts,
  ) {}

  private async groupResponse(group: ProductGroup): Promise<GroupResponse> {
    const productKeys = new Map(
      (await this.listProducts.execute()).map((view) => [view.product.id, view.product.key]),
    );
    return toGroupResponse(group, productKeys);
  }

  @Post('groups')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Create a product group',
    description:
      'SINGLE: one effectively active product per organization, from a subscription or a purchase. MULTIPLE: any.',
  })
  @ApiBody({ schema: CREATE_GROUP_OPENAPI })
  @ApiResponse({ status: 201, schema: GROUP_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 409)
  async createProductGroup(
    @Body(new ZodValidationPipe(createGroupSchema)) body: CreateGroupBody,
  ): Promise<GroupResponse> {
    try {
      return await this.groupResponse(await this.createGroup.execute(body));
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Get('groups')
  @ApiOperation({ summary: 'List product groups' })
  @ApiResponse({ status: 200, schema: GROUP_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  async groups(): Promise<{ items: GroupResponse[] }> {
    const productKeys = new Map(
      (await this.listProducts.execute()).map((view) => [view.product.id, view.product.key]),
    );
    return {
      items: (await this.listGroups.execute()).map((group) => toGroupResponse(group, productKeys)),
    };
  }

  @Patch('groups/:key')
  @ApiOperation({ summary: 'Rename a group or set its default product (SINGLE groups)' })
  @ApiParam({ name: 'key', type: String, example: GROUP_KEY_EXAMPLE })
  @ApiBody({ schema: UPDATE_GROUP_OPENAPI })
  @ApiResponse({ status: 200, schema: GROUP_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async updateProductGroup(
    @Param('key') groupKey: string,
    @Body(new ZodValidationPipe(updateGroupSchema)) body: UpdateGroupBody,
  ): Promise<GroupResponse> {
    try {
      return await this.groupResponse(await this.updateGroup.execute({ groupKey, ...body }));
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Delete('groups/:key')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete an empty group (`PRODUCT_GROUP_IN_USE` otherwise)' })
  @ApiParam({ name: 'key', type: String, example: GROUP_KEY_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Group deleted.' })
  @ApiErrorResponses(401, 404, 409)
  async deleteProductGroup(@Param('key') groupKey: string): Promise<void> {
    try {
      await this.deleteGroup.execute({ groupKey });
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Post('markets')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Create a market',
    description:
      'A commercial zone with its countries and currency, independent from the locale. A country belongs to one active market.',
  })
  @ApiBody({ schema: CREATE_MARKET_OPENAPI })
  @ApiResponse({ status: 201, schema: MARKET_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 409)
  async createCatalogMarket(
    @Body(new ZodValidationPipe(createMarketSchema)) body: CreateMarketBody,
  ): Promise<MarketResponse> {
    try {
      return toMarketResponse(await this.createMarket.execute(body));
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Get('markets')
  @ApiOperation({ summary: 'List markets' })
  @ApiResponse({ status: 200, schema: MARKET_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  async markets(): Promise<{ items: MarketResponse[] }> {
    return { items: (await this.listMarkets.execute()).map(toMarketResponse) };
  }

  @Patch('markets/:key')
  @ApiOperation({
    summary: 'Rename a market, change its countries or deactivate it (its currency never changes)',
  })
  @ApiParam({ name: 'key', type: String, example: MARKET_KEY_EXAMPLE })
  @ApiBody({ schema: UPDATE_MARKET_OPENAPI })
  @ApiResponse({ status: 200, schema: MARKET_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async updateCatalogMarket(
    @Param('key') marketKey: string,
    @Body(new ZodValidationPipe(updateMarketSchema)) body: UpdateMarketBody,
  ): Promise<MarketResponse> {
    try {
      return toMarketResponse(await this.updateMarket.execute({ marketKey, ...body }));
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Put('products/:key/revisions/:number/translations/:locale')
  @ApiOperation({
    summary: 'Write or correct how a revision is described in a locale',
    description:
      'Editorial content: correcting it needs no new revision and no customer migration.',
  })
  @ApiParam({ name: 'key', type: String, example: PRODUCT_KEY_EXAMPLE })
  @ApiParam({ name: 'locale', type: String, example: LOCALE_EXAMPLE })
  @ApiParam({ name: 'number', type: Number, example: 1 })
  @ApiBody({ schema: TRANSLATION_OPENAPI })
  @ApiResponse({ status: 200, schema: TRANSLATION_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async translate(
    @Param('key') productKey: string,
    @Param('number', ParseIntPipe) revision: number,
    @Param('locale') locale: string,
    @Body(new ZodValidationPipe(translationSchema)) body: TranslationBody,
  ): Promise<TranslationResponse> {
    try {
      return toTranslationResponse(
        await this.putTranslation.execute({ productKey, revision, locale, content: body }),
      );
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Delete('products/:key/revisions/:number/translations/:locale')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove the description of a revision in a locale' })
  @ApiParam({ name: 'key', type: String, example: PRODUCT_KEY_EXAMPLE })
  @ApiParam({ name: 'locale', type: String, example: LOCALE_EXAMPLE })
  @ApiParam({ name: 'number', type: Number, example: 1 })
  @ApiResponse({ status: 204, description: 'Translation removed.' })
  @ApiErrorResponses(401, 404)
  async untranslate(
    @Param('key') productKey: string,
    @Param('number', ParseIntPipe) revision: number,
    @Param('locale') locale: string,
  ): Promise<void> {
    try {
      await this.deleteTranslation.execute({ productKey, revision, locale });
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }
}
