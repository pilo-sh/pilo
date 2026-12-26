import { Body, Controller, Get, HttpCode, Inject, Param, Patch, Post } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { AdminRoute, ApiErrorResponses, ZodValidationPipe, ADMIN_AREAS } from '@pilo/http';
import { CancelSubscription, ResumeSubscription } from '../../application/cancel-subscription.js';
import { ChangeSubscription } from '../../application/change-subscription.js';
import { DescribeOrganizationCommerce } from '../../application/describe-organization-commerce.js';
import { PurchaseProduct } from '../../application/purchase-product.js';
import { RefundPurchase } from '../../application/refund-purchase.js';
import { Subscribe } from '../../application/subscribe.js';
import {
  ORGANIZATION_ID_EXAMPLE,
  PURCHASE_ID_EXAMPLE,
  SUBSCRIPTION_ID_EXAMPLE,
} from './catalog.constants.js';
import {
  assertId,
  toCatalogHttpError,
  toCommerceResponse,
  toPurchaseResponse,
  toSubscriptionResponse,
} from './catalog.mapper.js';
import {
  CANCEL_SUBSCRIPTION_OPENAPI,
  cancelSubscriptionSchema,
  CHANGE_SUBSCRIPTION_OPENAPI,
  changeSubscriptionSchema,
  COMMERCE_RESPONSE_OPENAPI,
  PURCHASE_RESPONSE_OPENAPI,
  SUBSCRIBE_OPENAPI,
  SUBSCRIPTION_RESPONSE_OPENAPI,
  subscribeSchema,
} from './catalog.schemas.js';
import type {
  CancelSubscriptionBody,
  ChangeSubscriptionBody,
  CommerceResponse,
  PurchaseResponse,
  SubscribeBody,
  SubscriptionResponse,
} from './catalog.types.js';

// Subscriptions and purchases of organizations, created without payment (ADR-008): a payment
// provider will later trigger the same use cases.
@AdminRoute(ADMIN_AREAS.subscriptions)
@Controller('admin')
export class CommerceAdminController {
  constructor(
    @Inject(Subscribe) private readonly subscribe: Subscribe,
    @Inject(ChangeSubscription) private readonly changeSubscription: ChangeSubscription,
    @Inject(CancelSubscription) private readonly cancelSubscription: CancelSubscription,
    @Inject(ResumeSubscription) private readonly resumeSubscription: ResumeSubscription,
    @Inject(PurchaseProduct) private readonly purchaseProduct: PurchaseProduct,
    @Inject(RefundPurchase) private readonly refundPurchase: RefundPurchase,
    @Inject(DescribeOrganizationCommerce) private readonly describe: DescribeOrganizationCommerce,
  ) {}

  @Get('organizations/:id/commerce')
  @ApiOperation({
    summary: "An organization's entitlements, subscriptions, purchases and current allocations",
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: COMMERCE_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 404)
  async commerce(@Param('id') organizationId: string): Promise<CommerceResponse> {
    assertId('organization', organizationId);
    try {
      return toCommerceResponse(await this.describe.execute({ organizationId }));
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Post('organizations/:id/subscriptions')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Subscribe an organization to a product at a recurring price',
    description: 'A plan is subscribed once (`PLAN_ALREADY_ACTIVE`): change it instead.',
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiBody({ schema: SUBSCRIBE_OPENAPI })
  @ApiResponse({ status: 201, schema: SUBSCRIPTION_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404, 409)
  async create(
    @Param('id') organizationId: string,
    @Body(new ZodValidationPipe(subscribeSchema)) body: SubscribeBody,
  ): Promise<SubscriptionResponse> {
    assertId('organization', organizationId);
    try {
      return toSubscriptionResponse(await this.subscribe.execute({ organizationId, ...body }));
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Patch('subscriptions/:id')
  @ApiOperation({
    summary: 'Change the product, price or quantity of a subscription',
    description:
      'IMMEDIATE keeps the allocation period and grants only the differential (a plan change never creates credits); NEXT_PERIOD schedules the change.',
  })
  @ApiParam({ name: 'id', type: String, example: SUBSCRIPTION_ID_EXAMPLE })
  @ApiBody({ schema: CHANGE_SUBSCRIPTION_OPENAPI })
  @ApiResponse({ status: 200, schema: SUBSCRIPTION_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404, 409)
  async change(
    @Param('id') subscriptionId: string,
    @Body(new ZodValidationPipe(changeSubscriptionSchema)) body: ChangeSubscriptionBody,
  ): Promise<SubscriptionResponse> {
    assertId('subscription', subscriptionId);
    try {
      return toSubscriptionResponse(
        await this.changeSubscription.execute({ subscriptionId, ...body }),
      );
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Post('subscriptions/:id/cancel')
  @HttpCode(200)
  @ApiOperation({ summary: 'End a subscription now or at the end of its period' })
  @ApiParam({ name: 'id', type: String, example: SUBSCRIPTION_ID_EXAMPLE })
  @ApiBody({ schema: CANCEL_SUBSCRIPTION_OPENAPI })
  @ApiResponse({ status: 200, schema: SUBSCRIPTION_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404, 409)
  async cancel(
    @Param('id') subscriptionId: string,
    @Body(new ZodValidationPipe(cancelSubscriptionSchema)) body: CancelSubscriptionBody,
  ): Promise<SubscriptionResponse> {
    assertId('subscription', subscriptionId);
    try {
      return toSubscriptionResponse(
        await this.cancelSubscription.execute({ subscriptionId, ...body }),
      );
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Post('subscriptions/:id/resume')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Resume a subscription set to end at the end of its period',
    description:
      'Undoes a cancellation `effective: END_OF_PERIOD` while the period runs: the subscription renews again. 400 when it is not set to end, 409 `SUBSCRIPTION_ENDED` once ended. A paid subscription is resumed by its organization through billing (`POST /v1/organizations/{organizationId}/billing/subscriptions/{subscriptionId}/resume`).',
  })
  @ApiParam({ name: 'id', type: String, example: SUBSCRIPTION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: SUBSCRIPTION_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404, 409)
  async resume(@Param('id') subscriptionId: string): Promise<SubscriptionResponse> {
    assertId('subscription', subscriptionId);
    try {
      return toSubscriptionResponse(await this.resumeSubscription.execute({ subscriptionId }));
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Post('organizations/:id/purchases')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Record a one-time purchase',
    description: 'Entitlements without end and one-time allocations; no subscription is created.',
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiBody({ schema: SUBSCRIBE_OPENAPI })
  @ApiResponse({ status: 201, schema: PURCHASE_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async purchase(
    @Param('id') organizationId: string,
    @Body(new ZodValidationPipe(subscribeSchema)) body: SubscribeBody,
  ): Promise<PurchaseResponse> {
    assertId('organization', organizationId);
    try {
      return toPurchaseResponse(await this.purchaseProduct.execute({ organizationId, ...body }));
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Post('purchases/:id/refund')
  @HttpCode(200)
  @ApiOperation({ summary: 'Refund a purchase: its entitlements stop' })
  @ApiParam({ name: 'id', type: String, example: PURCHASE_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: PURCHASE_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async refund(@Param('id') purchaseId: string): Promise<PurchaseResponse> {
    assertId('purchase', purchaseId);
    try {
      return toPurchaseResponse(await this.refundPurchase.execute({ purchaseId }));
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }
}
