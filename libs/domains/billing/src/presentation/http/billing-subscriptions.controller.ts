import { Body, Controller, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  ApiErrorResponses,
  ApiSessionTokenHeader,
  RuntimeRoute,
  SessionToken,
  ZodValidationPipe,
} from '@pilo-platform/http';
import { CancelBillingSubscription } from '../../application/cancel-billing-subscription.js';
import { ListBillingSubscriptions } from '../../application/list-billing-subscriptions.js';
import { ORGANIZATION_ID_EXAMPLE, SUBSCRIPTION_ID_EXAMPLE } from './billing.constants.js';
import {
  assertOrganizationId,
  toBillingHttpError,
  toBillingSubscriptionResponse,
} from './billing.mapper.js';
import {
  BILLING_SUBSCRIPTION_LIST_OPENAPI,
  BILLING_SUBSCRIPTION_OPENAPI,
  CANCEL_SUBSCRIPTION_OPENAPI,
  cancelSubscriptionSchema,
} from './billing.schemas.js';
import type { BillingSubscriptionResponse, CancelSubscriptionBody } from './billing.types.js';

// An organization's paid subscriptions (docs/BILLING.md § 5.2-5.4), for a member with
// billing.manage. The catalog changes only once the provider confirms.
@ApiTags('Organizations · Billing')
@RuntimeRoute()
@ApiSessionTokenHeader()
@Controller('organizations/:id/billing/subscriptions')
export class BillingSubscriptionsController {
  constructor(
    @Inject(ListBillingSubscriptions) private readonly listSubscriptions: ListBillingSubscriptions,
    @Inject(CancelBillingSubscription)
    private readonly cancelSubscription: CancelBillingSubscription,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Paid subscriptions of the organization' })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: BILLING_SUBSCRIPTION_LIST_OPENAPI })
  @ApiErrorResponses(401, 403, 404)
  async list(
    @SessionToken() sessionToken: string,
    @Param('id') organizationId: string,
  ): Promise<{ items: BillingSubscriptionResponse[] }> {
    assertOrganizationId(organizationId);
    try {
      const subscriptions = await this.listSubscriptions.execute({ sessionToken, organizationId });
      return { items: subscriptions.map(toBillingSubscriptionResponse) };
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }

  @Post(':subscriptionId/cancel')
  @HttpCode(202)
  @ApiOperation({
    summary: 'Cancel a paid subscription at the provider',
    description:
      'Asked to the provider first; rights change only once the provider confirms the end (at the end of the paid period by default). Accepted, not yet effective.',
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiParam({ name: 'subscriptionId', type: String, example: SUBSCRIPTION_ID_EXAMPLE })
  @ApiBody({ schema: CANCEL_SUBSCRIPTION_OPENAPI })
  @ApiResponse({ status: 202, schema: BILLING_SUBSCRIPTION_OPENAPI })
  @ApiErrorResponses(400, 401, 403, 404, 502)
  async cancel(
    @SessionToken() sessionToken: string,
    @Param('id') organizationId: string,
    @Param('subscriptionId') subscriptionId: string,
    @Body(new ZodValidationPipe(cancelSubscriptionSchema)) body: CancelSubscriptionBody,
  ): Promise<BillingSubscriptionResponse> {
    assertOrganizationId(organizationId);
    try {
      return toBillingSubscriptionResponse(
        await this.cancelSubscription.execute({
          sessionToken,
          organizationId,
          subscriptionId,
          atPeriodEnd: body.atPeriodEnd,
        }),
      );
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }
}
