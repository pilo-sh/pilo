import { Body, Controller, Get, HttpCode, Inject, Param, Patch, Post } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { AdminRoute, ADMIN_AREAS, ApiErrorResponses, ZodValidationPipe } from '@pilo/http';
import { Discounts } from '../../application/discounts.js';
import { DISCOUNT_ID_EXAMPLE, PROMOTION_CODE_ID_EXAMPLE } from './billing.constants.js';
import {
  toBillingHttpError,
  toDiscountResponse,
  toPromotionCodeResponse,
} from './billing.mapper.js';
import {
  CREATE_DISCOUNT_OPENAPI,
  CREATE_PROMOTION_CODE_OPENAPI,
  createDiscountSchema,
  createPromotionCodeSchema,
  DISCOUNT_LIST_OPENAPI,
  DISCOUNT_RESPONSE_OPENAPI,
  PROMOTION_CODE_RESPONSE_OPENAPI,
  UPDATE_DISCOUNT_OPENAPI,
  UPDATE_PROMOTION_CODE_OPENAPI,
  updateDiscountSchema,
  updatePromotionCodeSchema,
} from './billing.schemas.js';
import type {
  CreateDiscountBody,
  CreatePromotionCodeBody,
  DiscountResponse,
  PromotionCodeResponse,
  UpdateDiscountBody,
  UpdatePromotionCodeBody,
} from './billing.types.js';

function toDate(value: string | null | undefined): Date | null | undefined {
  return value === null || value === undefined ? value : new Date(value);
}

// Discounts and promotion codes (ADR-017 § 1): Platform validates and freezes them at checkout;
// the provider only applies them.
@AdminRoute(ADMIN_AREAS.billing)
@Controller('admin/billing')
export class DiscountsAdminController {
  constructor(@Inject(Discounts) private readonly discounts: Discounts) {}

  @Get('discounts')
  @ApiOperation({ summary: 'Every discount, newest first, archived ones included, with its codes' })
  @ApiResponse({ status: 200, schema: DISCOUNT_LIST_OPENAPI })
  @ApiErrorResponses(401)
  async list(): Promise<{ items: DiscountResponse[] }> {
    return { items: (await this.discounts.list()).map(toDiscountResponse) };
  }

  @Post('discounts')
  @ApiOperation({
    summary: 'Create a discount',
    description:
      'A percentage (`percentOff`), or a fixed amount (`amountOff`, minor units) in one `currency`; for one payment (`ONCE`), `durationMonths` months (`REPEATING`) or as long as the subscription (`FOREVER`). The value and the duration never change afterwards. `productIds` restricts it to catalog products (`422 PRODUCT_NOT_FOUND` lists unknown ones). Buyers use it through its promotion codes.',
  })
  @ApiBody({ schema: CREATE_DISCOUNT_OPENAPI })
  @ApiResponse({ status: 201, schema: DISCOUNT_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 422)
  async create(
    @Body(new ZodValidationPipe(createDiscountSchema)) body: CreateDiscountBody,
  ): Promise<DiscountResponse> {
    try {
      return toDiscountResponse(
        await this.discounts.create({ ...body, expiresAt: toDate(body.expiresAt) ?? undefined }),
      );
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }

  @Get('discounts/:id')
  @ApiOperation({ summary: 'A discount and its promotion codes' })
  @ApiParam({ name: 'id', type: String, example: DISCOUNT_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: DISCOUNT_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 404)
  async get(@Param('id') id: string): Promise<DiscountResponse> {
    try {
      return toDiscountResponse(await this.discounts.get(id));
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }

  @Patch('discounts/:id')
  @ApiOperation({
    summary: 'Change the name, products, limit or expiry of a discount',
    description:
      'Fields left out keep their value; `null` removes a limit or an expiry. Refused once archived (`409 DISCOUNT_ARCHIVED`).',
  })
  @ApiParam({ name: 'id', type: String, example: DISCOUNT_ID_EXAMPLE })
  @ApiBody({ schema: UPDATE_DISCOUNT_OPENAPI })
  @ApiResponse({ status: 200, schema: DISCOUNT_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404, 409, 422)
  async update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateDiscountSchema)) body: UpdateDiscountBody,
  ): Promise<DiscountResponse> {
    try {
      return toDiscountResponse(
        await this.discounts.update(id, { ...body, expiresAt: toDate(body.expiresAt) }),
      );
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }

  @Post('discounts/:id/archive')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Archive a discount: no new checkout uses it',
    description:
      'Subscriptions that already have it keep it until its duration ends. A discount is never deleted. Archiving again changes nothing.',
  })
  @ApiParam({ name: 'id', type: String, example: DISCOUNT_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: DISCOUNT_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 404)
  async archive(@Param('id') id: string): Promise<DiscountResponse> {
    try {
      return toDiscountResponse(await this.discounts.archive(id));
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }

  @Post('discounts/:id/codes')
  @ApiOperation({
    summary: 'Add a promotion code to a discount',
    description:
      'The code is unique in the instance without case (`409 PROMOTION_CODE_TAKEN`) and never changes. It may have its own limit and expiry. Refused on an archived discount (`409 DISCOUNT_ARCHIVED`).',
  })
  @ApiParam({ name: 'id', type: String, example: DISCOUNT_ID_EXAMPLE })
  @ApiBody({ schema: CREATE_PROMOTION_CODE_OPENAPI })
  @ApiResponse({ status: 201, schema: PROMOTION_CODE_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404, 409)
  async createCode(
    @Param('id') discountId: string,
    @Body(new ZodValidationPipe(createPromotionCodeSchema)) body: CreatePromotionCodeBody,
  ): Promise<PromotionCodeResponse> {
    try {
      return toPromotionCodeResponse(
        await this.discounts.createCode({
          ...body,
          discountId,
          expiresAt: toDate(body.expiresAt) ?? undefined,
        }),
      );
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }

  @Patch('promotion-codes/:id')
  @ApiOperation({
    summary: "Change a promotion code's limit or expiry",
    description:
      '`null` removes a limit or an expiry. Refused once archived (`409 PROMOTION_CODE_ARCHIVED`).',
  })
  @ApiParam({ name: 'id', type: String, example: PROMOTION_CODE_ID_EXAMPLE })
  @ApiBody({ schema: UPDATE_PROMOTION_CODE_OPENAPI })
  @ApiResponse({ status: 200, schema: PROMOTION_CODE_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404, 409)
  async updateCode(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updatePromotionCodeSchema)) body: UpdatePromotionCodeBody,
  ): Promise<PromotionCodeResponse> {
    try {
      return toPromotionCodeResponse(
        await this.discounts.updateCode(id, { ...body, expiresAt: toDate(body.expiresAt) }),
      );
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }

  @Post('promotion-codes/:id/archive')
  @HttpCode(200)
  @ApiOperation({ summary: 'Archive a promotion code: buyers can no longer use it' })
  @ApiParam({ name: 'id', type: String, example: PROMOTION_CODE_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: PROMOTION_CODE_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 404)
  async archiveCode(@Param('id') id: string): Promise<PromotionCodeResponse> {
    try {
      return toPromotionCodeResponse(await this.discounts.archiveCode(id));
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }
}
