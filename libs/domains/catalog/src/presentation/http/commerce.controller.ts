import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  ApiSessionTokenHeader,
  RuntimeRoute,
  SessionToken,
  RUNTIME_AREAS,
  ApiErrorCodes,
  ApiQueryParams,
  pageRequest,
  pageResponse,
  pageQuerySchema,
  type PageQuery,
  ZodValidationPipe,
} from '@pilo/http';
import { GetMyOrganizationCommerce } from '../../application/get-my-organization-commerce.js';
import { ORGANIZATION_ID_EXAMPLE, CATALOG_ERROR_CODES } from './catalog.constants.js';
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
@Controller('organizations/:organizationId')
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
    operationId: 'commerce.getEntitlements',
    summary: 'Effective entitlements of the organization',
    description:
      'Combined from its plan and add-ons. Pilo enforces only entitlements on its own resources; your backend enforces the others.',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: ENTITLEMENTS_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    401: [CATALOG_ERROR_CODES.sessionInvalid],
    403: [CATALOG_ERROR_CODES.accessPending, CATALOG_ERROR_CODES.forbidden],
    404: [CATALOG_ERROR_CODES.organizationNotFound],
  })
  async entitlements(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
  ): Promise<EntitlementsResponse> {
    return toEntitlementsResponse(await this.view(sessionToken, organizationId, false));
  }

  @Get('subscriptions')
  @ApiOperation({
    operationId: 'commerce.listSubscriptions',
    summary: 'Live subscriptions of the organization (billing.manage)',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiQueryParams(pageQuerySchema)
  @ApiResponse({ status: 200, schema: SUBSCRIPTION_LIST_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [],
    401: [CATALOG_ERROR_CODES.sessionInvalid],
    403: [CATALOG_ERROR_CODES.accessPending, CATALOG_ERROR_CODES.forbidden],
    404: [CATALOG_ERROR_CODES.organizationNotFound],
  })
  async subscriptions(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
    @Query(new ZodValidationPipe(pageQuerySchema)) page: PageQuery,
  ): Promise<{ items: SubscriptionResponse[] }> {
    assertId('organization', organizationId);
    try {
      return pageResponse(
        await this.commerce.subscriptions({
          sessionToken,
          organizationId,
          page: pageRequest(page),
        }),
        toSubscriptionResponse,
      );
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Get('purchases')
  @ApiOperation({
    operationId: 'commerce.listPurchases',
    summary: 'One-time purchases of the organization (billing.manage)',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiQueryParams(pageQuerySchema)
  @ApiResponse({ status: 200, schema: PURCHASE_LIST_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [],
    401: [CATALOG_ERROR_CODES.sessionInvalid],
    403: [CATALOG_ERROR_CODES.accessPending, CATALOG_ERROR_CODES.forbidden],
    404: [CATALOG_ERROR_CODES.organizationNotFound],
  })
  async purchases(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
    @Query(new ZodValidationPipe(pageQuerySchema)) page: PageQuery,
  ): Promise<{ items: PurchaseResponse[] }> {
    assertId('organization', organizationId);
    try {
      return pageResponse(
        await this.commerce.purchases({ sessionToken, organizationId, page: pageRequest(page) }),
        toPurchaseResponse,
      );
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }

  @Get('allocations')
  @ApiOperation({
    operationId: 'commerce.listAllocations',
    summary: 'Allocations in force (billing.manage)',
    description: 'Credits and included meter quantities granted for the current periods.',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiQueryParams(pageQuerySchema)
  @ApiResponse({ status: 200, schema: ALLOCATION_LIST_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [],
    401: [CATALOG_ERROR_CODES.sessionInvalid],
    403: [CATALOG_ERROR_CODES.accessPending, CATALOG_ERROR_CODES.forbidden],
    404: [CATALOG_ERROR_CODES.organizationNotFound],
  })
  async allocations(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
    @Query(new ZodValidationPipe(pageQuerySchema)) page: PageQuery,
  ): Promise<{ items: AllocationResponse[] }> {
    assertId('organization', organizationId);
    try {
      return pageResponse(
        await this.commerce.allocations({ sessionToken, organizationId, page: pageRequest(page) }),
        toAllocationResponse,
      );
    } catch (error) {
      throw toCatalogHttpError(error);
    }
  }
}
