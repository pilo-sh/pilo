import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Put, Query } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  AdminRoute,
  ApiErrorResponses,
  ZodValidationPipe,
  ADMIN_AREAS,
  AdminScope,
} from '@pilo-platform/http';
import { ListBillingAdapters } from '../../application/list-billing-adapters.js';
import { ConfigureBillingProvider } from '../../application/configure-billing-provider.js';
import { DeletePriceMapping } from '../../application/delete-price-mapping.js';
import { GetBillingProvider } from '../../application/get-billing-provider.js';
import { GetBillingSettings } from '../../application/get-billing-settings.js';
import { ListPriceMappings } from '../../application/list-price-mappings.js';
import { ListWebhookEvents } from '../../application/list-webhook-events.js';
import { PutPriceMapping } from '../../application/put-price-mapping.js';
import { UpdateBillingSettings } from '../../application/update-billing-settings.js';
import { WEBHOOK_EVENT_STATUSES } from '../../domain/billing.constants.js';
import { CATALOG_PRICE_ID_EXAMPLE } from './billing.constants.js';
import {
  toBillingHttpError,
  toBillingSettingsResponse,
  toPriceMappingResponse,
  toProviderResponse,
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
  PROVIDER_RESPONSE_OPENAPI,
  PUT_PRICE_MAPPING_OPENAPI,
  putPriceMappingSchema,
  WEBHOOK_EVENT_LIST_OPENAPI,
  webhookEventsQuerySchema,
  BILLING_ADAPTER_LIST_OPENAPI,
} from './billing.schemas.js';
import type {
  BillingSettingsBody,
  BillingSettingsResponse,
  ConfigureProviderBody,
  PriceMappingResponse,
  BillingAdapterResponse,
  ProviderResponse,
  PutPriceMappingBody,
  WebhookEventResponse,
  WebhookEventsQuery,
} from './billing.types.js';

// The instance's billing: the SaaS's own provider account and its policies (ADR-009). Pilo
// may read whether billing is configured, never the secrets.
@ApiTags('Admin · Billing')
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
    @Inject(ListBillingAdapters) private readonly listAdapters: ListBillingAdapters,
  ) {}

  @Put('provider')
  @ApiOperation({
    summary: "Plug the SaaS's own provider account into the instance",
    description:
      "Choose a `key`, register `/v1/billing/webhooks/{provider}/{key}` of this instance in the provider account, then send its signing secret here with the API secret. The secrets are checked with the provider, encrypted, and never returned. The new configuration becomes the active one for new payments; previous ones keep receiving their customers' events at their own path.",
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

  @Get('adapters')
  @ApiOperation({
    summary: 'Provider adapters this instance can use',
    description:
      "Platform's own view of each provider adapter component Pilo deployed (ADR-012): reachable, protocol version, compatible, capabilities. A provider is configured only once its adapter is compatible.",
  })
  @ApiResponse({ status: 200, schema: BILLING_ADAPTER_LIST_OPENAPI })
  @ApiErrorResponses(401)
  async adapters(): Promise<{ items: BillingAdapterResponse[] }> {
    return { items: await this.listAdapters.execute() };
  }

  @Get('provider')
  @ApiOperation({ summary: 'Whether billing is configured, and with which provider' })
  @ApiResponse({ status: 200, schema: PROVIDER_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  async provider(): Promise<ProviderResponse> {
    return toProviderResponse(await this.getProvider.execute());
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
  @ApiOperation({ summary: 'Price mappings of the active provider configuration' })
  @ApiResponse({ status: 200, schema: PRICE_MAPPING_LIST_OPENAPI })
  @ApiErrorResponses(401)
  async prices(): Promise<{ items: PriceMappingResponse[] }> {
    return { items: (await this.listMappings.execute()).map(toPriceMappingResponse) };
  }

  @Put('prices/:catalogPriceId')
  @ApiOperation({
    summary: 'Map a catalog price to a price at the provider',
    description:
      'The provider price must say the same as the catalog price (type, currency, amount, interval, interval count, active); otherwise `PRICE_MISMATCH` lists the differences. The catalog never carries provider ids.',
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
  @ApiQuery({ name: 'status', required: false, enum: WEBHOOK_EVENT_STATUSES })
  @ApiResponse({ status: 200, schema: WEBHOOK_EVENT_LIST_OPENAPI })
  @ApiErrorResponses(400, 401)
  async webhookEvents(
    @Query(new ZodValidationPipe(webhookEventsQuerySchema)) query: WebhookEventsQuery,
  ): Promise<{ items: WebhookEventResponse[] }> {
    return { items: (await this.listEvents.execute(query)).map(toWebhookEventResponse) };
  }
}
