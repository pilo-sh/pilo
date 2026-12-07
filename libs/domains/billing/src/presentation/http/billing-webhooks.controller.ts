import {
  Controller,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
  type RawBodyRequest,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { ApiErrorResponses, HttpError, PublicRoute } from '@pilo/http';
import { ReceiveWebhook } from '../../application/receive-webhook.js';
import {
  BILLING_ERROR_CODES,
  CONFIGURATION_KEY_EXAMPLE,
  PROVIDER_EXAMPLE,
} from './billing.constants.js';
import { toBillingHttpError } from './billing.mapper.js';

// The provider calls the SaaS's instance, never a central Pilo service (ADR-009). Public: authenticated by the
// provider's signature on the raw body, not by an API key.
@ApiTags('Webhooks')
@PublicRoute()
@Controller('billing/webhooks')
export class BillingWebhooksController {
  constructor(@Inject(ReceiveWebhook) private readonly receive: ReceiveWebhook) {}

  @Post(':provider/:configurationKey')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Receive a payment provider event',
    description:
      "Verified with the secret of the configuration named in the path (active or not: a previous account keeps sending its customers' events), stored once per configuration and provider event, then processed by the worker. A replay is acknowledged without effect. No payload is kept.",
  })
  @ApiParam({ name: 'provider', type: String, example: PROVIDER_EXAMPLE })
  @ApiParam({ name: 'configurationKey', type: String, example: CONFIGURATION_KEY_EXAMPLE })
  @ApiResponse({ status: 200, description: 'Received (or already received).' })
  @ApiErrorResponses(400, 404)
  async receiveEvent(
    @Param('provider') provider: string,
    @Param('configurationKey') configurationKey: string,
    @Req() request: RawBodyRequest<Request>,
  ): Promise<{ received: true }> {
    if (!request.rawBody) {
      throw new HttpError(400, BILLING_ERROR_CODES.webhookSignatureInvalid, 'Missing body');
    }
    try {
      await this.receive.execute({
        provider,
        configurationKey,
        rawBody: request.rawBody,
        headers: request.headers,
      });
      return { received: true };
    } catch (error) {
      throw toBillingHttpError(error);
    }
  }
}
