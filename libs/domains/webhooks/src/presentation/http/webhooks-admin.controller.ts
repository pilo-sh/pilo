import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import {
  ADMIN_AREAS,
  AdminRoute,
  ApiErrorResponses,
  ApiQueryParams,
  InstanceLevel,
  ZodValidationPipe,
} from '@pilo/http';
import { ManageWebhookEndpoints } from '../../application/manage-webhook-endpoints.js';
import { ManageWebhookSettings } from '../../application/manage-webhook-settings.js';
import { WebhookDeliveryLog } from '../../application/webhook-delivery-log.js';
import { WEBHOOK_EVENT_TYPES } from '../../domain/webhooks.constants.js';
import { WEBHOOK_DELIVERY_ID_EXAMPLE, WEBHOOK_ENDPOINT_ID_EXAMPLE } from './webhooks.constants.js';
import {
  toWebhookDeliveryDetailResponse,
  toWebhookDeliveryListResponse,
  toWebhookEndpointResponse,
  toWebhookEndpointWithSecretResponse,
  toWebhookSettingsResponse,
  toWebhooksHttpError,
} from './webhooks.mapper.js';
import {
  CREATE_WEBHOOK_ENDPOINT_OPENAPI,
  createWebhookEndpointSchema,
  RESEND_FAILED_WEBHOOK_DELIVERIES_OPENAPI,
  RESEND_FAILED_WEBHOOK_DELIVERIES_RESPONSE_OPENAPI,
  resendFailedWebhookDeliveriesSchema,
  UPDATE_WEBHOOK_ENDPOINT_OPENAPI,
  UPDATE_WEBHOOK_SETTINGS_OPENAPI,
  updateWebhookEndpointSchema,
  updateWebhookSettingsSchema,
  WEBHOOK_DELIVERY_DETAIL_RESPONSE_OPENAPI,
  WEBHOOK_DELIVERY_LIST_RESPONSE_OPENAPI,
  WEBHOOK_ENDPOINT_LIST_RESPONSE_OPENAPI,
  WEBHOOK_ENDPOINT_RESPONSE_OPENAPI,
  WEBHOOK_ENDPOINT_WITH_SECRET_RESPONSE_OPENAPI,
  WEBHOOK_EVENT_TYPES_RESPONSE_OPENAPI,
  WEBHOOK_SETTINGS_RESPONSE_OPENAPI,
  webhookDeliveryQuerySchema,
} from './webhooks.schemas.js';
import type {
  CreateWebhookEndpointBody,
  ResendFailedWebhookDeliveriesBody,
  ResendFailedWebhookDeliveriesResponse,
  UpdateWebhookEndpointBody,
  UpdateWebhookSettingsBody,
  WebhookDeliveryDetailResponse,
  WebhookDeliveryListResponse,
  WebhookDeliveryQuery,
  WebhookEndpointListResponse,
  WebhookEndpointResponse,
  WebhookEndpointWithSecretResponse,
  WebhookEventTypesResponse,
  WebhookSettingsResponse,
} from './webhooks.types.js';

// The endpoints that receive the instance's signed events (ADR-018), and their settings.
@AdminRoute(ADMIN_AREAS.webhooks)
@Controller('admin/webhooks')
export class WebhooksAdminController {
  constructor(
    @Inject(ManageWebhookEndpoints) private readonly endpoints: ManageWebhookEndpoints,
    @Inject(ManageWebhookSettings) private readonly settings: ManageWebhookSettings,
    @Inject(WebhookDeliveryLog) private readonly deliveries: WebhookDeliveryLog,
  ) {}

  @Get('event-types')
  @ApiOperation({ summary: 'The event types an endpoint can subscribe to' })
  @ApiResponse({ status: 200, schema: WEBHOOK_EVENT_TYPES_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  eventTypes(): WebhookEventTypesResponse {
    return { items: [...WEBHOOK_EVENT_TYPES] };
  }

  @Get('endpoints')
  @ApiOperation({
    summary: 'List the webhook endpoints, oldest first (secrets are never returned)',
  })
  @ApiResponse({ status: 200, schema: WEBHOOK_ENDPOINT_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  async list(): Promise<WebhookEndpointListResponse> {
    return { items: (await this.endpoints.list()).map(toWebhookEndpointResponse) };
  }

  @Post('endpoints')
  @ApiOperation({
    summary: 'Register a webhook endpoint',
    description: 'Answers its signing secret, shown only once.',
  })
  @ApiBody({ schema: CREATE_WEBHOOK_ENDPOINT_OPENAPI })
  @ApiResponse({ status: 201, schema: WEBHOOK_ENDPOINT_WITH_SECRET_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 409, 422)
  async create(
    @Body(new ZodValidationPipe(createWebhookEndpointSchema)) body: CreateWebhookEndpointBody,
  ): Promise<WebhookEndpointWithSecretResponse> {
    try {
      return toWebhookEndpointWithSecretResponse(await this.endpoints.create(body));
    } catch (error) {
      throw toWebhooksHttpError(error);
    }
  }

  @Get('endpoints/:id')
  @ApiOperation({ summary: 'Read a webhook endpoint' })
  @ApiParam({ name: 'id', example: WEBHOOK_ENDPOINT_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: WEBHOOK_ENDPOINT_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 404)
  async read(@Param('id') id: string): Promise<WebhookEndpointResponse> {
    try {
      return toWebhookEndpointResponse(await this.endpoints.get(id));
    } catch (error) {
      throw toWebhooksHttpError(error);
    }
  }

  @Patch('endpoints/:id')
  @ApiOperation({ summary: 'Change a webhook endpoint, turn it off or back on' })
  @ApiParam({ name: 'id', example: WEBHOOK_ENDPOINT_ID_EXAMPLE })
  @ApiBody({ schema: UPDATE_WEBHOOK_ENDPOINT_OPENAPI })
  @ApiResponse({ status: 200, schema: WEBHOOK_ENDPOINT_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404, 422)
  async update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateWebhookEndpointSchema)) body: UpdateWebhookEndpointBody,
  ): Promise<WebhookEndpointResponse> {
    try {
      return toWebhookEndpointResponse(await this.endpoints.update(id, body));
    } catch (error) {
      throw toWebhooksHttpError(error);
    }
  }

  @Post('endpoints/:id/rotate-secret')
  @HttpCode(200)
  @ApiOperation({
    summary: "Replace an endpoint's signing secret",
    description: 'The previous secret stops signing at once. The new one is shown only now.',
  })
  @ApiParam({ name: 'id', example: WEBHOOK_ENDPOINT_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: WEBHOOK_ENDPOINT_WITH_SECRET_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 404)
  async rotateSecret(@Param('id') id: string): Promise<WebhookEndpointWithSecretResponse> {
    try {
      return toWebhookEndpointWithSecretResponse(await this.endpoints.rotateSecret(id));
    } catch (error) {
      throw toWebhooksHttpError(error);
    }
  }

  @Delete('endpoints/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a webhook endpoint' })
  @ApiParam({ name: 'id', example: WEBHOOK_ENDPOINT_ID_EXAMPLE })
  @ApiResponse({ status: 204 })
  @ApiErrorResponses(401, 404)
  async delete(@Param('id') id: string): Promise<void> {
    try {
      await this.endpoints.delete(id);
    } catch (error) {
      throw toWebhooksHttpError(error);
    }
  }

  @Get('endpoints/:id/deliveries')
  @ApiOperation({
    summary: "List an endpoint's deliveries, newest first",
    description: 'Kept 30 days, like their events.',
  })
  @ApiParam({ name: 'id', example: WEBHOOK_ENDPOINT_ID_EXAMPLE })
  @ApiQueryParams(webhookDeliveryQuerySchema)
  @ApiResponse({ status: 200, schema: WEBHOOK_DELIVERY_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async listDeliveries(
    @Param('id') id: string,
    @Query(new ZodValidationPipe(webhookDeliveryQuerySchema)) query: WebhookDeliveryQuery,
  ): Promise<WebhookDeliveryListResponse> {
    try {
      return toWebhookDeliveryListResponse(
        await this.deliveries.list(id, {
          status: query.status,
          before: query.cursor,
          limit: query.limit,
        }),
      );
    } catch (error) {
      throw toWebhooksHttpError(error);
    }
  }

  @Post('endpoints/:id/resend-failed')
  @HttpCode(200)
  @ApiOperation({
    summary: "Send again an endpoint's failed deliveries of a period",
    description:
      'For an endpoint that was down: its FAILED deliveries created in the period are tried again within seconds. The endpoint must be on.',
  })
  @ApiParam({ name: 'id', example: WEBHOOK_ENDPOINT_ID_EXAMPLE })
  @ApiBody({ schema: RESEND_FAILED_WEBHOOK_DELIVERIES_OPENAPI })
  @ApiResponse({ status: 200, schema: RESEND_FAILED_WEBHOOK_DELIVERIES_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404, 409)
  async resendFailed(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(resendFailedWebhookDeliveriesSchema))
    body: ResendFailedWebhookDeliveriesBody,
  ): Promise<ResendFailedWebhookDeliveriesResponse> {
    try {
      return {
        resent: await this.deliveries.resendFailed(id, {
          from: new Date(body.from),
          to: new Date(body.to),
        }),
      };
    } catch (error) {
      throw toWebhooksHttpError(error);
    }
  }

  @Get('deliveries/:id')
  @ApiOperation({
    summary: 'Read a delivery: the body sent and every attempt',
    description: 'The response bodies of the endpoint are never kept.',
  })
  @ApiParam({ name: 'id', example: WEBHOOK_DELIVERY_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: WEBHOOK_DELIVERY_DETAIL_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 404)
  async readDelivery(@Param('id') id: string): Promise<WebhookDeliveryDetailResponse> {
    try {
      return toWebhookDeliveryDetailResponse(await this.deliveries.get(id));
    } catch (error) {
      throw toWebhooksHttpError(error);
    }
  }

  @Post('deliveries/:id/resend')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Send a delivery again',
    description:
      'Once it has succeeded or failed, and while its endpoint is on: tried again within seconds, with the same event id and the whole retry schedule.',
  })
  @ApiParam({ name: 'id', example: WEBHOOK_DELIVERY_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: WEBHOOK_DELIVERY_DETAIL_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 404, 409)
  async resendDelivery(@Param('id') id: string): Promise<WebhookDeliveryDetailResponse> {
    try {
      return toWebhookDeliveryDetailResponse(await this.deliveries.resend(id));
    } catch (error) {
      throw toWebhooksHttpError(error);
    }
  }

  @Get('settings')
  @ApiOperation({ summary: "Read the instance's webhook settings" })
  @ApiResponse({ status: 200, schema: WEBHOOK_SETTINGS_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  async readSettings(): Promise<WebhookSettingsResponse> {
    return toWebhookSettingsResponse(await this.settings.get());
  }

  // Whether the worker may call private addresses is decided by whoever runs the instance: on an
  // operated one it would let an application's developer reach the operator's own network.
  @Put('settings')
  @InstanceLevel()
  @ApiOperation({
    summary: "Replace the instance's webhook settings",
    description:
      'allowPrivateAddresses lets endpoints point to private, loopback or link-local addresses, for local testing. Off by default.',
  })
  @ApiBody({ schema: UPDATE_WEBHOOK_SETTINGS_OPENAPI })
  @ApiResponse({ status: 200, schema: WEBHOOK_SETTINGS_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401)
  async replaceSettings(
    @Body(new ZodValidationPipe(updateWebhookSettingsSchema)) body: UpdateWebhookSettingsBody,
  ): Promise<WebhookSettingsResponse> {
    return toWebhookSettingsResponse(await this.settings.update(body));
  }
}
