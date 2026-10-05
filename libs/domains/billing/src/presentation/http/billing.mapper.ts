import { HttpError } from '@pilo-platform/http';
import type { ProviderView } from '../../application/billing.types.js';
import type { BillingSettings } from '../../domain/billing-settings.js';
import {
  BillingInvalidError,
  BillingNotConfiguredError,
  CatalogPriceNotFoundError,
  ConfigurationKeyTakenError,
  ConfigurationNotFoundError,
  PriceMappingNotFoundError,
  PriceMismatchError,
  ProviderCredentialsRejectedError,
  ProviderPriceNotFoundError,
  ProviderUnavailableError,
  UnknownProviderError,
  WebhookSignatureError,
} from '../../domain/errors.js';
import type { PriceMapping } from '../../domain/price-mapping.js';
import type { WebhookEvent } from '../../domain/webhook-event.js';
import { BILLING_ERROR_CODES } from './billing.constants.js';
import type {
  BillingSettingsResponse,
  PriceMappingResponse,
  ProviderResponse,
  WebhookEventResponse,
} from './billing.types.js';

export function toProviderResponse(view: ProviderView): ProviderResponse {
  return view;
}

export function toBillingSettingsResponse(settings: BillingSettings): BillingSettingsResponse {
  const { updatedAt, ...state } = settings.toState();
  return { ...state, updatedAt: updatedAt?.toISOString() ?? null };
}

export function toPriceMappingResponse(mapping: PriceMapping): PriceMappingResponse {
  const state = mapping.toState();
  return { ...state, createdAt: state.createdAt.toISOString() };
}

export function toWebhookEventResponse(event: WebhookEvent): WebhookEventResponse {
  const state = event.toState();
  return {
    ...state,
    receivedAt: state.receivedAt.toISOString(),
    processedAt: state.processedAt?.toISOString() ?? null,
  };
}

export function toBillingHttpError(error: unknown): unknown {
  if (error instanceof PriceMismatchError) {
    return new HttpError(422, BILLING_ERROR_CODES.priceMismatch, error.message, {
      details: { fields: error.fields },
    });
  }
  const statuses: [new (...args: never[]) => Error, number, string][] = [
    [BillingNotConfiguredError, 409, BILLING_ERROR_CODES.billingNotConfigured],
    [UnknownProviderError, 404, BILLING_ERROR_CODES.providerNotFound],
    [ConfigurationNotFoundError, 404, BILLING_ERROR_CODES.configurationNotFound],
    [ConfigurationKeyTakenError, 409, BILLING_ERROR_CODES.configurationKeyTaken],
    [ProviderCredentialsRejectedError, 422, BILLING_ERROR_CODES.credentialsRejected],
    [ProviderUnavailableError, 502, BILLING_ERROR_CODES.providerUnavailable],
    [CatalogPriceNotFoundError, 404, BILLING_ERROR_CODES.priceNotFound],
    [ProviderPriceNotFoundError, 422, BILLING_ERROR_CODES.providerPriceNotFound],
    [PriceMappingNotFoundError, 404, BILLING_ERROR_CODES.priceMappingNotFound],
    [WebhookSignatureError, 400, BILLING_ERROR_CODES.webhookSignatureInvalid],
    [BillingInvalidError, 400, BILLING_ERROR_CODES.invalidRequest],
  ];
  const match = statuses.find(([type]) => error instanceof type);
  return match && error instanceof Error ? new HttpError(match[1], match[2], error.message) : error;
}
