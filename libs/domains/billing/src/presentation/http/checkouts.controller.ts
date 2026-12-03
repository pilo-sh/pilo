import { Body, Controller, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  ApiErrorResponses,
  ApiSessionTokenHeader,
  RuntimeRoute,
  SessionToken,
  ZodValidationPipe,
  RUNTIME_AREAS,
} from '@pilo/http';
import { CreateCheckout } from '../../application/create-checkout.js';
import { GetCheckout } from '../../application/get-checkout.js';
import { CHECKOUT_ID_EXAMPLE, ORGANIZATION_ID_EXAMPLE } from './billing.constants.js';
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
@Controller('organizations/:id/checkouts')
export class CheckoutsController {
  constructor(
    @Inject(CreateCheckout) private readonly createCheckout: CreateCheckout,
    @Inject(GetCheckout) private readonly getCheckout: GetCheckout,
  ) {}

  @Post()
  @HttpCode(201)
  @ApiOperation({
    summary: "Start paying for a one-time price at the instance's provider",
    description:
      "Send only the catalog price, or a checkout link's token, and the promotion code the buyer typed if any: Platform resolves what is sold, validates the code and freezes both. Redirect the person to `url`; the provider sends them back to the link's or the instance's return URLs.",
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiBody({ schema: CREATE_CHECKOUT_OPENAPI })
  @ApiResponse({ status: 201, schema: CHECKOUT_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 403, 404, 409, 422, 502)
  async create(
    @SessionToken() sessionToken: string,
    @Param('id') organizationId: string,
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
    summary: 'A checkout, for the return page to wait for PAID',
    description: 'Reading a checkout never grants anything.',
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiParam({ name: 'checkoutId', type: String, example: CHECKOUT_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: CHECKOUT_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 403, 404)
  async show(
    @SessionToken() sessionToken: string,
    @Param('id') organizationId: string,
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
