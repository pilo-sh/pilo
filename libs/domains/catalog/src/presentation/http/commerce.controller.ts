import { Controller, Get, Inject, Param } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  ApiErrorResponses,
  ApiSessionTokenHeader,
  RuntimeRoute,
  SessionToken,
  RUNTIME_AREAS,
} from '@pilo-platform/http';
import { GetMyOrganizationCommerce } from '../../application/get-my-organization-commerce.js';
import { ORGANIZATION_ID_EXAMPLE } from './catalog.constants.js';
import {
  assertId,
  toAllocationResponse,
  toCatalogHttpError,
  toEntitlementsResponse,
  toPurchaseResponse,
  toSubscriptionResponse,
} from './catalog.mapper.js';
import {
  ALLOCATION_LIST_RESPONSE_OPENAPI,
  ENTITLEMENTS_RESPONSE_OPENAPI,
  PURCHASE_LIST_RESPONSE_OPENAPI,
  SUBSCRIPTION_LIST_RESPONSE_OPENAPI,
} from './catalog.schemas.js';
import type {
  AllocationResponse,
  EntitlementsResponse,
  PurchaseResponse,
  SubscriptionResponse,
} from './catalog.types.js';

// What the signed-in person's organization has: entitlements for every member; subscriptions,
// purchases and allocations with billing.manage.
@ApiTags('Organizations · Subscriptions')
@RuntimeRoute(RUNTIME_AREAS.billing)
@ApiSessionTokenHeader()
@Controller('organizations/:id')
export class CommerceController {
  constructor(
    @Inject(GetMyOrganizationCommerce) private readonly commerce: GetMyOrganizationCommerce,
  ) {}

  private async view(sessionToken: string, organizationId: string, billing: boolean) {
    assertId('organization', organizationId);
    try {
      return await this.commerce.execute({ sessionToken, organizationId, billing });
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Get('entitlements')
  @ApiOperation({
    summary: 'Effective entitlements of the organization',
    description:
      'Combined from its plan and add-ons. Platform enforces only entitlements on its own resources; your backend enforces the others.',
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: ENTITLEMENTS_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 403, 404)
  async entitlements(
    @SessionToken() sessionToken: string,
    @Param('id') organizationId: string,
  ): Promise<EntitlementsResponse> {
    return toEntitlementsResponse(await this.view(sessionToken, organizationId, false));
  }

  @Get('subscriptions')
  @ApiOperation({ summary: 'Live subscriptions of the organization (billing.manage)' })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: SUBSCRIPTION_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 403, 404)
  async subscriptions(
    @SessionToken() sessionToken: string,
    @Param('id') organizationId: string,
  ): Promise<{ items: SubscriptionResponse[] }> {
    const view = await this.view(sessionToken, organizationId, true);
    return { items: view.subscriptions.map(toSubscriptionResponse) };
  }

  @Get('purchases')
  @ApiOperation({ summary: 'One-time purchases of the organization (billing.manage)' })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: PURCHASE_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 403, 404)
  async purchases(
    @SessionToken() sessionToken: string,
    @Param('id') organizationId: string,
  ): Promise<{ items: PurchaseResponse[] }> {
    const view = await this.view(sessionToken, organizationId, true);
    return { items: view.purchases.map(toPurchaseResponse) };
  }

  @Get('allocations')
  @ApiOperation({
    summary: 'Allocations in force (billing.manage)',
    description: 'Credits and included meter quantities granted for the current periods.',
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: ALLOCATION_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 403, 404)
  async allocations(
    @SessionToken() sessionToken: string,
    @Param('id') organizationId: string,
  ): Promise<{ items: AllocationResponse[] }> {
    const view = await this.view(sessionToken, organizationId, true);
    return { items: view.allocations.map(toAllocationResponse) };
  }
}
