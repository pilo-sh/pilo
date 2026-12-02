import { HttpError } from '@pilo/http';
import type { WebhookEndpointWithSecret } from '../../application/webhooks.types.js';
import {
  WebhookEndpointNotFoundError,
  WebhookEndpointsLimitError,
  WebhooksInvalidError,
  WebhookUrlRefusedError,
} from '../../domain/errors.js';
import type { WebhookEndpoint } from '../../domain/webhook-endpoint.js';
import type { WebhookSettingsState } from '../../domain/webhooks.types.js';
import { WEBHOOKS_ERROR_CODES } from './webhooks.constants.js';
import type {
  WebhookEndpointResponse,
  WebhookEndpointWithSecretResponse,
  WebhookSettingsResponse,
} from './webhooks.types.js';

// Never exposes the (encrypted) secret.
export function toWebhookEndpointResponse(endpoint: WebhookEndpoint): WebhookEndpointResponse {
  const {
    encryptedSecret: _secret,
    failingSince,
    createdAt,
    updatedAt,
    ...state
  } = endpoint.toState();
  return {
    ...state,
    failingSince: failingSince?.toISOString() ?? null,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
}

export function toWebhookEndpointWithSecretResponse({
  endpoint,
  secret,
}: WebhookEndpointWithSecret): WebhookEndpointWithSecretResponse {
  return { ...toWebhookEndpointResponse(endpoint), secret };
}

export function toWebhookSettingsResponse(settings: WebhookSettingsState): WebhookSettingsResponse {
  return {
    allowPrivateAddresses: settings.allowPrivateAddresses,
    updatedAt: settings.updatedAt?.toISOString() ?? null,
  };
}

export function toWebhooksHttpError(error: unknown): unknown {
  if (error instanceof WebhooksInvalidError) {
    return new HttpError(400, WEBHOOKS_ERROR_CODES.invalidRequest, error.message, {
      details: { fields: [{ path: error.field, message: error.message }] },
    });
  }
  if (error instanceof WebhookUrlRefusedError) {
    return new HttpError(422, WEBHOOKS_ERROR_CODES.urlRefused, error.message, {
      details: { fields: [{ path: error.field, message: error.message }] },
    });
  }
  if (error instanceof WebhookEndpointNotFoundError) {
    return new HttpError(404, WEBHOOKS_ERROR_CODES.endpointNotFound, error.message);
  }
  if (error instanceof WebhookEndpointsLimitError) {
    return new HttpError(409, WEBHOOKS_ERROR_CODES.endpointsLimitReached, error.message);
  }
  return error;
}
