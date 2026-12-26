import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import {
  AdminRoute,
  ApiErrorResponses,
  ZodValidationPipe,
  ADMIN_AREAS,
  AdminScope,
  ApiQueryParams,
} from '@pilo/http';
import { ConfigureBillingProvider } from '../../application/configure-billing-provider.js';
import { DeletePriceMapping } from '../../application/delete-price-mapping.js';
import { DisconnectBillingProvider } from '../../application/disconnect-billing-provider.js';
import { ListProviderConfigurations } from '../../application/list-provider-configurations.js';
import { RetireProviderConfiguration } from '../../application/retire-provider-configuration.js';
import { GetBillingProvider } from '../../application/get-billing-provider.js';
import { GetBillingSettings } from '../../application/get-billing-settings.js';
import { ListPriceMappings } from '../../application/list-price-mappings.js';
import { ListWebhookEvents } from '../../application/list-webhook-events.js';
import { PutPriceMapping } from '../../application/put-price-mapping.js';
import { RetryWebhookEvent } from '../../application/retry-webhook-event.js';
import { UpdateBillingSettings } from '../../application/update-billing-settings.js';
import { OpenBillingPortal } from '../../application/open-billing-portal.js';
import {
  CATALOG_PRICE_ID_EXAMPLE,
  CONFIGURATION_ID_EXAMPLE,
  ORGANIZATION_ID_EXAMPLE,
  WEBHOOK_EVENT_ID_EXAMPLE,
} from './billing.constants.js';
import {
  assertOrganizationId,
  toBillingHttpError,
  toBillingSettingsResponse,
  toPriceMappingResponse,
  toProviderConfigurationResponse,
  toProviderResponse,
  toRetiredConfigurationResponse,
  toWebhookEventResponse,
} from './billing.mapper.js';
import {
  BILLING_SETTINGS_OPENAPI,
  BILLING_SETTINGS_RESPONSE_OPENAPI,
  billingSettingsSchema,
  CONFIGURE_PROVIDER_OPENAPI,
  configureProviderSchema,
  PRICE_MAPPING_LIST_OPENAPI,
  PRICE_MAPPING_RESPONSE_OPENAPI,
  PROVIDER_CONFIGURATION_LIST_OPENAPI,
  PROVIDER_RESPONSE_OPENAPI,
  RETIRED_CONFIGURATION_OPENAPI,
  PUT_PRICE_MAPPING_OPENAPI,
  putPriceMappingSchema,
  WEBHOOK_EVENT_LIST_OPENAPI,
  WEBHOOK_EVENT_RESPONSE_OPENAPI,
  webhookEventsQuerySchema,
  BILLING_PORTAL_OPENAPI,
} from './billing.schemas.js';
import type {
  BillingSettingsBody,
  BillingSettingsResponse,
  ConfigureProviderBody,
  PriceMappingResponse,
  ProviderConfigurationResponse,
  ProviderResponse,
  RetiredConfigurationResponse,
  PutPriceMappingBody,
  WebhookEventResponse,
  WebhookEventsQuery,
  BillingPortalResponse,
} from './billing.types.js';

// The instance's billing: the SaaS's own provider account and its policies (ADR-009). The admin
// may read whether billing is configured, never the secrets.
@AdminRoute(ADMIN_AREAS.billing)
@Controller('admin/billing')
export class BillingAdminController {
  constructor(
    @Inject(ConfigureBillingProvider) private readonly configure: ConfigureBillingProvider,
    @Inject(GetBillingProvider) private readonly getProvider: GetBillingProvider,
    @Inject(GetBillingSettings) private readonly getSettings: GetBillingSettings,
    @Inject(UpdateBillingSettings) private readonly updateSettings: UpdateBillingSettings,
    @Inject(PutPriceMapping) private readonly putMapping: PutPriceMapping,
    @Inject(DeletePriceMapping) private readonly deleteMapping: DeletePriceMapping,
    @Inject(ListPriceMappings) private readonly listMappings: ListPriceMappings,
    @Inject(ListWebhookEvents) private readonly listEvents: ListWebhookEvents,
    @Inject(RetryWebhookEvent) private readonly retryEvent: RetryWebhookEvent,
    @Inject(DisconnectBillingProvider) private readonly disconnect: DisconnectBillingProvider,
    @Inject(ListProviderConfigurations)
    private readonly listConfigurations: ListProviderConfigurations,
    @Inject(RetireProviderConfiguration) private readonly retire: RetireProviderConfiguration,
    @Inject(OpenBillingPortal) private readonly openPortal: OpenBillingPortal,
  ) {}

  @Put('provider')
  @ApiOperation({
    summary: "Plug the SaaS's own provider account into the instance",
    description:
      "One key (ADR-016): Pilo checks it with the provider (`PROVIDER_CREDENTIALS_REJECTED`, or `PROVIDER_CREDENTIALS_INSUFFICIENT` naming the missing permissions in `details.permissions`), then creates the webhook endpoint `/v1/billing/webhooks/{provider}/{key}` under `publicBaseUrl` and keeps its signing secret (`PROVIDER_WEBHOOK_URL_REJECTED` when the provider cannot use that address). For an instance the provider cannot reach, give the `webhookSecret` of an endpoint registered by hand instead. The secrets are encrypted and never returned. The new configuration becomes the active one for new payments; previous ones keep receiving their customers' events at their own path.",
  })
  @ApiBody({ schema: CONFIGURE_PROVIDER_OPENAPI })
  @ApiResponse({ status: 200, schema: PROVIDER_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404, 409, 422, 502)
  async putProvider(
    @Body(new ZodValidationPipe(configureProviderSchema)) body: ConfigureProviderBody,
  ): Promise<ProviderResponse> {
    try {
      return toProviderResponse(await this.configure.execute(body));
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }

  @Get('provider')
  @ApiOperation({ summary: 'Whether billing is configured, and with which provider' })
  @ApiResponse({ status: 200, schema: PROVIDER_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  async provider(): Promise<ProviderResponse> {
    return toProviderResponse(await this.getProvider.execute());
  }

  @Delete('provider')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Disconnect the active provider configuration: stop new payments',
    description:
      'Checkouts then answer `BILLING_NOT_CONFIGURED`. The configuration keeps serving the relations it holds (renewals, plan changes, cancellations, the customer portal and their webhooks), with its key and its webhook endpoint (ADR-016). Nothing to disconnect is not an error.',
  })
  @ApiResponse({ status: 204 })
  @ApiErrorResponses(401)
  async disconnectProvider(): Promise<void> {
    await this.disconnect.execute();
  }

  @Get('provider-configurations')
  @ApiOperation({
    summary: 'Every provider configuration, newest first, with the relations still using it',
  })
  @ApiResponse({ status: 200, schema: PROVIDER_CONFIGURATION_LIST_OPENAPI })
  @ApiErrorResponses(401)
  async configurations(): Promise<{ items: ProviderConfigurationResponse[] }> {
    const views = await this.listConfigurations.execute();
    return { items: views.map(toProviderConfigurationResponse) };
  }

  @Post('provider-configurations/:id/retire')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Retire a disconnected configuration no relation uses any more',
    description:
      'Deletes the webhook endpoint Pilo created at the provider, and only that one, then erases the secrets; its webhook address answers 404 from then on. Refused while the configuration is active (`CONFIGURATION_ACTIVE`: disconnect it first) or while ongoing subscriptions or payable checkouts use it (`CONFIGURATION_IN_USE`, counts in `details`). Retiring again changes nothing.',
  })
  @ApiParam({ name: 'id', type: String, example: CONFIGURATION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: RETIRED_CONFIGURATION_OPENAPI })
  @ApiErrorResponses(401, 404, 409, 502)
  async retireConfiguration(@Param('id') id: string): Promise<RetiredConfigurationResponse> {
    try {
      return toRetiredConfigurationResponse(await this.retire.execute(id));
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }

  @Get('settings')
  @ApiOperation({ summary: 'Billing policies of the instance' })
  @ApiResponse({ status: 200, schema: BILLING_SETTINGS_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  async settings(): Promise<BillingSettingsResponse> {
    return toBillingSettingsResponse(await this.getSettings.execute());
  }

  @Put('settings')
  @ApiOperation({
    summary: 'Change the billing policies (settings left out keep their value)',
    description:
      'Return URLs come from here, never from the caller. After a failed renewal and the grace period, the paid subscription ends and the catalog group rules decide what follows.',
  })
  @ApiBody({ schema: BILLING_SETTINGS_OPENAPI })
  @ApiResponse({ status: 200, schema: BILLING_SETTINGS_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401)
  async putSettings(
    @Body(new ZodValidationPipe(billingSettingsSchema)) body: BillingSettingsBody,
  ): Promise<BillingSettingsResponse> {
    try {
      return toBillingSettingsResponse(await this.updateSettings.execute(body));
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }

  @Get('prices')
  @ApiOperation({
    summary: 'Price mappings of the active provider configuration',
    description:
      'Each says who made the provider price (`origin`: `CREATED` by Pilo when it published the catalog price, `MANUAL` when the admin linked it) and what that price says about tax (`taxBehavior`).',
  })
  @ApiResponse({ status: 200, schema: PRICE_MAPPING_LIST_OPENAPI })
  @ApiErrorResponses(401)
  async prices(): Promise<{ items: PriceMappingResponse[] }> {
    return { items: (await this.listMappings.execute()).map(toPriceMappingResponse) };
  }

  @Put('prices/:catalogPriceId')
  @ApiOperation({
    summary: 'Map a catalog price to a price at the provider',
    description:
      'The provider price must say the same as the catalog price (type, currency, amount, interval, interval count, active); otherwise `PRICE_MISMATCH` lists the differing fields (`details.fields`) with the values of the catalog and of the provider (`details.differences`). With a tax handling, the provider price must also carry the tax behaviour the configuration sells with (`PRICE_TAX_BEHAVIOR_MISMATCH`, `details.expected` and `details.actual`). The mapping answers `origin: MANUAL`: Pilo never changes a price linked here. To have Pilo create the provider price itself, publish the catalog price instead. The catalog never carries provider ids.',
  })
  @ApiParam({ name: 'catalogPriceId', type: String, example: CATALOG_PRICE_ID_EXAMPLE })
  @ApiBody({ schema: PUT_PRICE_MAPPING_OPENAPI })
  @ApiResponse({ status: 200, schema: PRICE_MAPPING_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404, 409, 422, 502)
  async putPrice(
    @Param('catalogPriceId') catalogPriceId: string,
    @Body(new ZodValidationPipe(putPriceMappingSchema)) body: PutPriceMappingBody,
  ): Promise<PriceMappingResponse> {
    try {
      return toPriceMappingResponse(await this.putMapping.execute({ catalogPriceId, ...body }));
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }

  @Delete('prices/:catalogPriceId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove a price mapping: the price can no longer be paid' })
  @ApiParam({ name: 'catalogPriceId', type: String, example: CATALOG_PRICE_ID_EXAMPLE })
  @ApiResponse({ status: 204 })
  @ApiErrorResponses(401, 404, 409)
  async deletePrice(@Param('catalogPriceId') catalogPriceId: string): Promise<void> {
    try {
      await this.deleteMapping.execute({ catalogPriceId });
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }

  @Get('webhook-events')
  @AdminScope(ADMIN_AREAS.subscriptions.read)
  @ApiOperation({ summary: 'The webhook inbox, most recent first (100)' })
  @ApiQueryParams(webhookEventsQuerySchema)
  @ApiResponse({ status: 200, schema: WEBHOOK_EVENT_LIST_OPENAPI })
  @ApiErrorResponses(400, 401)
  async webhookEvents(
    @Query(new ZodValidationPipe(webhookEventsQuerySchema)) query: WebhookEventsQuery,
  ): Promise<{ items: WebhookEventResponse[] }> {
    return { items: (await this.listEvents.execute(query)).map(toWebhookEventResponse) };
  }

  @Post('webhook-events/:webhookEventId/retry')
  @HttpCode(202)
  @ApiOperation({
    summary: 'Process a failed inbox event again',
    description:
      "Once the cause of a failure is fixed (a permission of the provider's key, a price mapping…), queues the event's processing again. Processing re-reads the provider's state, so a replay is safe. A resend from the provider's dashboard does the same. Only a `FAILED` event can be retried (`WEBHOOK_EVENT_NOT_FAILED`); the answer is the event as it stands, its outcome shows in the inbox.",
  })
  @ApiParam({ name: 'webhookEventId', type: String, example: WEBHOOK_EVENT_ID_EXAMPLE })
  @ApiResponse({ status: 202, schema: WEBHOOK_EVENT_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 404, 409)
  async retryWebhookEvent(
    @Param('webhookEventId') webhookEventId: string,
  ): Promise<WebhookEventResponse> {
    try {
      return toWebhookEventResponse(await this.retryEvent.execute({ webhookEventId }));
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }
  @Post('organizations/:organizationId/portal')
  @HttpCode(200)
  @AdminScope(ADMIN_AREAS.subscriptions.write)
  @ApiOperation({
    summary: 'A customer portal link for an organization',
    description:
      "The provider's customer portal of the organization, as its billing manager would open it (`POST /v1/organizations/{organizationId}/billing/portal`), to hand over to them. The short-lived URL acts as the customer until it expires: share it only with the organization. Answers `NO_BILLING_CUSTOMER` while the organization has never reached the provider.",
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: BILLING_PORTAL_OPENAPI })
  @ApiErrorResponses(400, 401, 409, 422, 502)
  async portal(@Param('organizationId') organizationId: string): Promise<BillingPortalResponse> {
    assertOrganizationId(organizationId);
    try {
      return await this.openPortal.forAdmin({ organizationId });
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }
}
