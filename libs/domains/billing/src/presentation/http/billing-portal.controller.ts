import { Controller, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  ApiSessionTokenHeader,
  RuntimeRoute,
  SessionToken,
  RUNTIME_AREAS,
  ApiErrorCodes,
} from '@pilo/http';
import { OpenBillingPortal } from '../../application/open-billing-portal.js';
import { ORGANIZATION_ID_EXAMPLE, BILLING_ERROR_CODES } from './billing.constants.js';
import { assertOrganizationId, toBillingHttpError } from './billing.mapper.js';
import { BILLING_PORTAL_OPENAPI } from './billing.schemas.js';
import type { BillingPortalResponse } from './billing.types.js';

// The provider's customer portal (docs/BILLING.md § 5.7), for a member with billing.manage.
@ApiTags('Organizations · Billing')
@RuntimeRoute(RUNTIME_AREAS.billing)
@ApiSessionTokenHeader()
@Controller('organizations/:organizationId/billing/portal')
export class BillingPortalController {
  constructor(@Inject(OpenBillingPortal) private readonly openPortal: OpenBillingPortal) {}

  @Post()
  @HttpCode(200)
  @ApiOperation({
    operationId: 'billing.openPortal',
    summary: "Open the provider's customer portal",
    description:
      'Returns a short-lived URL. What the customer does there reaches Pilo as provider events; coming back changes nothing by itself.',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: BILLING_PORTAL_OPENAPI })
  @ApiErrorCodes({
    401: [BILLING_ERROR_CODES.sessionInvalid],
    403: [BILLING_ERROR_CODES.accessPending, BILLING_ERROR_CODES.forbidden],
    404: [BILLING_ERROR_CODES.organizationNotFound],
    409: [BILLING_ERROR_CODES.billingNotConfigured, BILLING_ERROR_CODES.noBillingCustomer],
    422: [BILLING_ERROR_CODES.portalNotConfigured],
    502: [BILLING_ERROR_CODES.providerUnavailable],
  })
  async open(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
  ): Promise<BillingPortalResponse> {
    assertOrganizationId(organizationId);
    try {
      return await this.openPortal.execute({ sessionToken, organizationId });
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }
}
