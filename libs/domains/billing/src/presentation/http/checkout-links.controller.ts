import { Controller, Get, Inject, Param } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { HttpError, RuntimeRoute, RUNTIME_AREAS, ApiErrorCodes } from '@pilo/http';
import { ResolveCheckoutLink } from '../../application/resolve-checkout-link.js';
import { BILLING_ERROR_CODES, CHECKOUT_LINK_TOKEN_EXAMPLE } from './billing.constants.js';
import { toBillingHttpError, toResolvedCheckoutLinkResponse } from './billing.mapper.js';
import { checkoutLinkTokenSchema, RESOLVED_CHECKOUT_LINK_OPENAPI } from './billing.schemas.js';
import type { ResolvedCheckoutLinkResponse } from './billing.types.js';

// Reading a checkout link (ADR-017 § 4): machine to machine (API key), no person. The SaaS's
// app shows its own page from it, signs the visitor in, then creates the checkout.
@ApiTags('Checkout links')
@RuntimeRoute(RUNTIME_AREAS.billing)
@Controller('checkout-links')
export class CheckoutLinksController {
  constructor(@Inject(ResolveCheckoutLink) private readonly resolve: ResolveCheckoutLink) {}

  @Get(':token')
  @ApiOperation({
    operationId: 'billing.getCheckoutLink',
    summary: 'What a checkout link sells, and whether a checkout may start from it',
    description:
      'The offer, its price and market, the promotion code applied in advance with the amounts it gives, and `usable` with its `reason`. The token is not a secret; reading grants nothing.',
  })
  @ApiParam({ name: 'token', type: String, example: CHECKOUT_LINK_TOKEN_EXAMPLE })
  @ApiResponse({ status: 200, schema: RESOLVED_CHECKOUT_LINK_OPENAPI })
  @ApiErrorCodes({
    401: [],
    403: [],
    404: [BILLING_ERROR_CODES.checkoutLinkNotFound],
  })
  async get(@Param('token') token: string): Promise<ResolvedCheckoutLinkResponse> {
    if (!checkoutLinkTokenSchema.safeParse(token).success) {
      throw new HttpError(404, BILLING_ERROR_CODES.checkoutLinkNotFound, 'Checkout link not found');
    }
    try {
      return toResolvedCheckoutLinkResponse(await this.resolve.execute(token));
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }
}
