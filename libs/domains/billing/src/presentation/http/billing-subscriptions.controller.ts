import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  ApiSessionTokenHeader,
  RuntimeRoute,
  SessionToken,
  ZodValidationPipe,
  RUNTIME_AREAS,
  ApiErrorCodes,
  ApiQueryParams,
  pageRequest,
  pageResponse,
  pageQuerySchema,
  type PageQuery,
} from '@pilo/http';
import { CancelBillingSubscription } from '../../application/cancel-billing-subscription.js';
import { ResumeBillingSubscription } from '../../application/resume-billing-subscription.js';
import { ChangeSubscriptionPlan } from '../../application/change-subscription-plan.js';
import { ListBillingSubscriptions } from '../../application/list-billing-subscriptions.js';
import {
  ORGANIZATION_ID_EXAMPLE,
  SUBSCRIPTION_ID_EXAMPLE,
  BILLING_ERROR_CODES,
} from './billing.constants.js';
import {
  assertOrganizationId,
  toBillingHttpError,
  toBillingSubscriptionResponse,
} from './billing.mapper.js';
import {
  BILLING_SUBSCRIPTION_LIST_OPENAPI,
  BILLING_SUBSCRIPTION_OPENAPI,
  CANCEL_SUBSCRIPTION_OPENAPI,
  CHANGE_SUBSCRIPTION_OPENAPI,
  cancelSubscriptionSchema,
  changeSubscriptionSchema,
} from './billing.schemas.js';
import type {
  BillingSubscriptionResponse,
  CancelSubscriptionBody,
  ChangeSubscriptionBody,
} from './billing.types.js';

// An organization's paid subscriptions (docs/BILLING.md § 5.2-5.4), for a member with
// billing.manage. The catalog changes only once the provider confirms.
@ApiTags('Organizations · Billing')
@RuntimeRoute(RUNTIME_AREAS.billing)
@ApiSessionTokenHeader()
@Controller('organizations/:organizationId/billing/subscriptions')
export class BillingSubscriptionsController {
  constructor(
    @Inject(ListBillingSubscriptions) private readonly listSubscriptions: ListBillingSubscriptions,
    @Inject(CancelBillingSubscription)
    private readonly cancelSubscription: CancelBillingSubscription,
    @Inject(ResumeBillingSubscription)
    private readonly resumeSubscription: ResumeBillingSubscription,
    @Inject(ChangeSubscriptionPlan) private readonly changePlan: ChangeSubscriptionPlan,
  ) {}

  @Get()
  @ApiOperation({
    operationId: 'billing.listSubscriptions',
    summary: 'Paid subscriptions of the organization',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiQueryParams(pageQuerySchema)
  @ApiResponse({ status: 200, schema: BILLING_SUBSCRIPTION_LIST_OPENAPI })
  @ApiErrorCodes({
    400: [],
    401: [BILLING_ERROR_CODES.sessionInvalid],
    403: [BILLING_ERROR_CODES.accessPending, BILLING_ERROR_CODES.forbidden],
    404: [BILLING_ERROR_CODES.organizationNotFound],
  })
  async list(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
    @Query(new ZodValidationPipe(pageQuerySchema)) page: PageQuery,
  ): Promise<{ items: BillingSubscriptionResponse[] }> {
    assertOrganizationId(organizationId);
    try {
      return pageResponse(
        await this.listSubscriptions.execute({
          sessionToken,
          organizationId,
          page: pageRequest(page),
        }),
        toBillingSubscriptionResponse,
      );
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }

  @Post(':subscriptionId/change')
  @HttpCode(202)
  @ApiOperation({
    operationId: 'billing.changeSubscription',
    summary: 'Change the product, price or quantity of a paid subscription',
    description:
      'Asked to the provider first: now (prorated, applied once that invoice is paid) or at the renewal. Rights change only once the provider bills the new plan. Accepted, not yet effective; see pendingChange.',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiParam({ name: 'subscriptionId', type: String, example: SUBSCRIPTION_ID_EXAMPLE })
  @ApiBody({ schema: CHANGE_SUBSCRIPTION_OPENAPI })
  @ApiResponse({ status: 202, schema: BILLING_SUBSCRIPTION_OPENAPI })
  @ApiErrorCodes({
    400: [BILLING_ERROR_CODES.invalidRequest],
    401: [BILLING_ERROR_CODES.sessionInvalid],
    403: [BILLING_ERROR_CODES.accessPending, BILLING_ERROR_CODES.forbidden],
    404: [BILLING_ERROR_CODES.organizationNotFound, BILLING_ERROR_CODES.subscriptionNotFound],
    422: [BILLING_ERROR_CODES.changeNotAllowed],
    502: [BILLING_ERROR_CODES.providerUnavailable],
  })
  async change(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
    @Param('subscriptionId') subscriptionId: string,
    @Body(new ZodValidationPipe(changeSubscriptionSchema)) body: ChangeSubscriptionBody,
  ): Promise<BillingSubscriptionResponse> {
    assertOrganizationId(organizationId);
    try {
      return toBillingSubscriptionResponse(
        await this.changePlan.execute({ sessionToken, organizationId, subscriptionId, ...body }),
      );
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }

  @Post(':subscriptionId/cancel')
  @HttpCode(202)
  @ApiOperation({
    operationId: 'billing.cancelSubscription',
    summary: 'Cancel a paid subscription at the provider',
    description:
      'Asked to the provider first; rights change only once the provider confirms the end (at the end of the paid period by default). Accepted, not yet effective.',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiParam({ name: 'subscriptionId', type: String, example: SUBSCRIPTION_ID_EXAMPLE })
  @ApiBody({ schema: CANCEL_SUBSCRIPTION_OPENAPI })
  @ApiResponse({ status: 202, schema: BILLING_SUBSCRIPTION_OPENAPI })
  @ApiErrorCodes({
    400: [BILLING_ERROR_CODES.invalidRequest],
    401: [BILLING_ERROR_CODES.sessionInvalid],
    403: [BILLING_ERROR_CODES.accessPending, BILLING_ERROR_CODES.forbidden],
    404: [BILLING_ERROR_CODES.organizationNotFound, BILLING_ERROR_CODES.subscriptionNotFound],
    502: [BILLING_ERROR_CODES.providerUnavailable],
  })
  async cancel(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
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
          cancellation:
            body.reason || body.comment
              ? { reason: body.reason ?? null, comment: body.comment ?? null }
              : null,
        }),
      );
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }
  @Post(':subscriptionId/resume')
  @HttpCode(202)
  @ApiOperation({
    operationId: 'billing.resumeSubscription',
    summary: 'Keep a paid subscription set to end at the end of its period',
    description:
      'Undoes a cancellation at the end of the period, made here or in the customer portal: asked to the provider first, then the subscription renews again (`cancelAtPeriodEnd` turns false once the provider confirms). 400 when it is not set to end or has ended. Accepted, not yet effective.',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiParam({ name: 'subscriptionId', type: String, example: SUBSCRIPTION_ID_EXAMPLE })
  @ApiResponse({ status: 202, schema: BILLING_SUBSCRIPTION_OPENAPI })
  @ApiErrorCodes({
    400: [BILLING_ERROR_CODES.invalidRequest],
    401: [BILLING_ERROR_CODES.sessionInvalid],
    403: [BILLING_ERROR_CODES.accessPending, BILLING_ERROR_CODES.forbidden],
    404: [BILLING_ERROR_CODES.organizationNotFound, BILLING_ERROR_CODES.subscriptionNotFound],
    502: [BILLING_ERROR_CODES.providerUnavailable],
  })
  async resume(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
    @Param('subscriptionId') subscriptionId: string,
  ): Promise<BillingSubscriptionResponse> {
    assertOrganizationId(organizationId);
    try {
      return toBillingSubscriptionResponse(
        await this.resumeSubscription.execute({ sessionToken, organizationId, subscriptionId }),
      );
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }
}
