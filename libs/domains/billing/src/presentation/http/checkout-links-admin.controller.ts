import { Body, Controller, Get, HttpCode, Inject, Param, Patch, Post } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { AdminRoute, ADMIN_AREAS, ApiErrorResponses, ZodValidationPipe } from '@pilo/http';
import { CheckoutLinks } from '../../application/checkout-links.js';
import { CHECKOUT_LINK_ID_EXAMPLE } from './billing.constants.js';
import { toBillingHttpError, toCheckoutLinkResponse } from './billing.mapper.js';
import {
  CHECKOUT_LINK_LIST_OPENAPI,
  CHECKOUT_LINK_RESPONSE_OPENAPI,
  CREATE_CHECKOUT_LINK_OPENAPI,
  createCheckoutLinkSchema,
  UPDATE_CHECKOUT_LINK_OPENAPI,
  updateCheckoutLinkSchema,
} from './billing.schemas.js';
import type {
  CheckoutLinkResponse,
  CreateCheckoutLinkBody,
  UpdateCheckoutLinkBody,
} from './billing.types.js';

function toDate(value: string | null | undefined): Date | null | undefined {
  return value === null || value === undefined ? value : new Date(value);
}

// Checkout links (ADR-017 § 4): records the SaaS's app resolves with its API key. Platform
// hosts no page.
@AdminRoute(ADMIN_AREAS.billing)
@Controller('admin/billing/checkout-links')
export class CheckoutLinksAdminController {
  constructor(@Inject(CheckoutLinks) private readonly links: CheckoutLinks) {}

  @Get()
  @ApiOperation({ summary: 'Every checkout link, newest first, archived ones included' })
  @ApiResponse({ status: 200, schema: CHECKOUT_LINK_LIST_OPENAPI })
  @ApiErrorResponses(401)
  async list(): Promise<{ items: CheckoutLinkResponse[] }> {
    return { items: (await this.links.list()).map(toCheckoutLinkResponse) };
  }

  @Post()
  @ApiOperation({
    summary: 'Create a checkout link',
    description:
      "For one catalog price (`404 PRICE_NOT_FOUND`), with a default quantity, optionally a promotion code applied in advance, its own return addresses and an expiry. Share `url` (from the instance's checkoutLinkUrlTemplate) or the token.",
  })
  @ApiBody({ schema: CREATE_CHECKOUT_LINK_OPENAPI })
  @ApiResponse({ status: 201, schema: CHECKOUT_LINK_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404, 422)
  async create(
    @Body(new ZodValidationPipe(createCheckoutLinkSchema)) body: CreateCheckoutLinkBody,
  ): Promise<CheckoutLinkResponse> {
    try {
      return toCheckoutLinkResponse(
        await this.links.create({ ...body, expiresAt: toDate(body.expiresAt) ?? undefined }),
      );
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }

  @Get(':id')
  @ApiOperation({ summary: 'A checkout link' })
  @ApiParam({ name: 'id', type: String, example: CHECKOUT_LINK_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: CHECKOUT_LINK_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 404)
  async get(@Param('id') id: string): Promise<CheckoutLinkResponse> {
    try {
      return toCheckoutLinkResponse(await this.links.get(id));
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Change a checkout link',
    description:
      'Fields left out keep their value; null removes an optional one. The price never changes. An archived link is refused (`409 CHECKOUT_LINK_ARCHIVED`).',
  })
  @ApiParam({ name: 'id', type: String, example: CHECKOUT_LINK_ID_EXAMPLE })
  @ApiBody({ schema: UPDATE_CHECKOUT_LINK_OPENAPI })
  @ApiResponse({ status: 200, schema: CHECKOUT_LINK_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404, 409, 422)
  async update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateCheckoutLinkSchema)) body: UpdateCheckoutLinkBody,
  ): Promise<CheckoutLinkResponse> {
    try {
      return toCheckoutLinkResponse(
        await this.links.update(id, { ...body, expiresAt: toDate(body.expiresAt) }),
      );
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }

  @Post(':id/archive')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Archive a checkout link',
    description: 'No new checkout starts from it; idempotent.',
  })
  @ApiParam({ name: 'id', type: String, example: CHECKOUT_LINK_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: CHECKOUT_LINK_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 404)
  async archive(@Param('id') id: string): Promise<CheckoutLinkResponse> {
    try {
      return toCheckoutLinkResponse(await this.links.archive(id));
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }
}
