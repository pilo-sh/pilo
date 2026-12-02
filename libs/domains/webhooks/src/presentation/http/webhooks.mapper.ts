import { HttpError } from '@pilo/http';
import type {
  WebhookDeliveryDetail,
  WebhookDeliveryPage,
  WebhookDeliverySummary,
  WebhookEndpointWithSecret,
} from '../../application/webhooks.types.js';
import {
  WebhookDeliveryNotFoundError,
  WebhookDeliveryPendingError,
  WebhookEndpointDisabledError,
  WebhookEndpointNotFoundError,
  WebhookEndpointsLimitError,
  WebhooksInvalidError,
  WebhookUrlRefusedError,
} from '../../domain/errors.js';
import type { WebhookEndpoint } from '../../domain/webhook-endpoint.js';
import { webhookPayload } from '../../domain/webhook-event.js';
import type {
  WebhookDeliveryState,
  WebhookEventType,
  WebhookSettingsState,
} from '../../domain/webhooks.types.js';
import { WEBHOOKS_ERROR_CODES } from './webhooks.constants.js';
import type {
  WebhookDeliveryDetailResponse,
  WebhookDeliveryListResponse,
  WebhookDeliveryResponse,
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

function toDeliveryResponse(
  delivery: WebhookDeliveryState,
  event: { type: WebhookEventType; occurredAt: Date },
  lastAttempt: WebhookDeliverySummary['lastAttempt'],
): WebhookDeliveryResponse {
  return {
    id: delivery.id,
    endpointId: delivery.endpointId,
    eventId: delivery.eventId,
    eventType: event.type,
    occurredAt: event.occurredAt.toISOString(),
    status: delivery.status,
    attempts: delivery.attempts,
    // While an attempt runs, nextAttemptAt is the end of its claim: still the next one at most.
    nextAttemptAt: delivery.status === 'PENDING' ? delivery.nextAttemptAt.toISOString() : null,
    lastAttemptAt: delivery.lastAttemptAt?.toISOString() ?? null,
    lastAttempt,
    createdAt: delivery.createdAt.toISOString(),
  };
}

export function toWebhookDeliveryListResponse(
  page: WebhookDeliveryPage,
): WebhookDeliveryListResponse {
  return {
    items: page.items.map((item) =>
      toDeliveryResponse(
        item.delivery,
        { type: item.eventType, occurredAt: item.occurredAt },
        item.lastAttempt,
      ),
    ),
    pageInfo: { nextCursor: page.next },
  };
}

export function toWebhookDeliveryDetailResponse({
  delivery,
  event,
  attempts,
}: WebhookDeliveryDetail): WebhookDeliveryDetailResponse {
  const last = attempts.at(-1);
  return {
    ...toDeliveryResponse(
      delivery,
      event,
      last ? { httpStatus: last.httpStatus, error: last.error } : null,
    ),
    payload: JSON.parse(webhookPayload(event)) as WebhookDeliveryDetailResponse['payload'],
    attemptLog: attempts.map((attempt) => ({
      id: attempt.id,
      attemptedAt: attempt.attemptedAt.toISOString(),
      httpStatus: attempt.httpStatus,
      error: attempt.error,
      durationMs: attempt.durationMs,
    })),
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
  if (error instanceof WebhookDeliveryNotFoundError) {
    return new HttpError(404, WEBHOOKS_ERROR_CODES.deliveryNotFound, error.message);
  }
  if (error instanceof WebhookDeliveryPendingError) {
    return new HttpError(409, WEBHOOKS_ERROR_CODES.deliveryPending, error.message);
  }
  if (error instanceof WebhookEndpointDisabledError) {
    return new HttpError(409, WEBHOOKS_ERROR_CODES.endpointDisabled, error.message);
  }
  if (error instanceof WebhookEndpointsLimitError) {
    return new HttpError(409, WEBHOOKS_ERROR_CODES.endpointsLimitReached, error.message);
  }
  return error;
}
