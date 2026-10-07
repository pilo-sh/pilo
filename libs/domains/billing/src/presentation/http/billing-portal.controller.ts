import { Controller, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  ApiErrorResponses,
  ApiSessionTokenHeader,
  RuntimeRoute,
  SessionToken,
  RUNTIME_AREAS,
} from '@pilo-platform/http';
import { OpenBillingPortal } from '../../application/open-billing-portal.js';
import { ORGANIZATION_ID_EXAMPLE } from './billing.constants.js';
import { assertOrganizationId, toBillingHttpError } from './billing.mapper.js';
import { BILLING_PORTAL_OPENAPI } from './billing.schemas.js';
import type { BillingPortalResponse } from './billing.types.js';

// The provider's customer portal (docs/BILLING.md § 5.7), for a member with billing.manage.
@ApiTags('Organizations · Billing')
@RuntimeRoute(RUNTIME_AREAS.billing)
@ApiSessionTokenHeader()
@Controller('organizations/:id/billing/portal')
export class BillingPortalController {
  constructor(@Inject(OpenBillingPortal) private readonly openPortal: OpenBillingPortal) {}

  @Post()
  @HttpCode(200)
  @ApiOperation({
    summary: "Open the provider's customer portal",
    description:
      'Returns a short-lived URL. What the customer does there reaches Platform as provider events; coming back changes nothing by itself.',
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: BILLING_PORTAL_OPENAPI })
  @ApiErrorResponses(401, 403, 404, 409, 422, 502)
  async open(
    @SessionToken() sessionToken: string,
    @Param('id') organizationId: string,
  ): Promise<BillingPortalResponse> {
    assertOrganizationId(organizationId);
    try {
      return await this.openPortal.execute({ sessionToken, organizationId });
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }
}
