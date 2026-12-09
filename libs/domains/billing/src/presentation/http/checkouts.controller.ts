import { Body, Controller, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  ApiSessionTokenHeader,
  RuntimeRoute,
  SessionToken,
  ZodValidationPipe,
  RUNTIME_AREAS,
  ApiErrorCodes,
} from '@pilo/http';
import { CreateCheckout } from '../../application/create-checkout.js';
import { GetCheckout } from '../../application/get-checkout.js';
import {
  CHECKOUT_ID_EXAMPLE,
  ORGANIZATION_ID_EXAMPLE,
  BILLING_ERROR_CODES,
} from './billing.constants.js';
import { assertOrganizationId, toBillingHttpError, toCheckoutResponse } from './billing.mapper.js';
import {
  CHECKOUT_RESPONSE_OPENAPI,
  CREATE_CHECKOUT_OPENAPI,
  createCheckoutSchema,
} from './billing.schemas.js';
import type { CheckoutResponse, CreateCheckoutBody } from './billing.types.js';

// Paying for a product (docs/BILLING.md § 5.1), for a member with billing.manage. The response
// and the return page grant nothing: only a payment the provider confirms does.
@ApiTags('Organizations · Billing')
@RuntimeRoute(RUNTIME_AREAS.billing)
@ApiSessionTokenHeader()
@Controller('organizations/:organizationId/checkouts')
export class CheckoutsController {
  constructor(
    @Inject(CreateCheckout) private readonly createCheckout: CreateCheckout,
    @Inject(GetCheckout) private readonly getCheckout: GetCheckout,
  ) {}

  @Post()
  @HttpCode(201)
  @ApiOperation({
    operationId: 'billing.createCheckout',
    summary: "Start paying for a one-time price at the instance's provider",
    description:
      "Send only the catalog price, or a checkout link's token, and the promotion code the buyer typed if any: Pilo resolves what is sold, validates the code and freezes both. Redirect the person to `url`; the provider sends them back to the link's or the instance's return URLs.",
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiBody({ schema: CREATE_CHECKOUT_OPENAPI })
  @ApiResponse({ status: 201, schema: CHECKOUT_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [BILLING_ERROR_CODES.invalidRequest],
    401: [BILLING_ERROR_CODES.sessionInvalid],
    403: [BILLING_ERROR_CODES.accessPending, BILLING_ERROR_CODES.forbidden],
    404: [BILLING_ERROR_CODES.checkoutLinkNotFound, BILLING_ERROR_CODES.organizationNotFound],
    409: [BILLING_ERROR_CODES.billingNotConfigured],
    422: [
      BILLING_ERROR_CODES.checkoutLinkUnusable,
      BILLING_ERROR_CODES.priceNotPayable,
      BILLING_ERROR_CODES.promotionCodeInvalid,
      BILLING_ERROR_CODES.credentialsInsufficient,
    ],
    502: [BILLING_ERROR_CODES.providerUnavailable],
  })
  async create(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
    @Body(new ZodValidationPipe(createCheckoutSchema)) body: CreateCheckoutBody,
  ): Promise<CheckoutResponse> {
    assertOrganizationId(organizationId);
    try {
      return toCheckoutResponse(
        await this.createCheckout.execute({ sessionToken, organizationId, ...body }),
      );
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }

  @Get(':checkoutId')
  @ApiOperation({
    operationId: 'billing.getCheckout',
    summary: 'A checkout, for the return page to wait for PAID',
    description: 'Reading a checkout never grants anything.',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiParam({ name: 'checkoutId', type: String, example: CHECKOUT_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: CHECKOUT_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    401: [BILLING_ERROR_CODES.sessionInvalid],
    403: [BILLING_ERROR_CODES.accessPending, BILLING_ERROR_CODES.forbidden],
    404: [BILLING_ERROR_CODES.checkoutNotFound, BILLING_ERROR_CODES.organizationNotFound],
  })
  async show(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
    @Param('checkoutId') checkoutId: string,
  ): Promise<CheckoutResponse> {
    assertOrganizationId(organizationId);
    try {
      return toCheckoutResponse(
        await this.getCheckout.execute({ sessionToken, organizationId, checkoutId }),
      );
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }
}
