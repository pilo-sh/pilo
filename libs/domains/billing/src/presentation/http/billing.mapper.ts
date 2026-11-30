import { HttpError } from '@pilo-platform/http';
import { ID_PATTERN } from '@pilo-platform/ids';
import type { BillingSubscription } from '../../domain/billing-subscription.js';
import type { Checkout } from '../../domain/checkout.js';
import type { ProviderView } from '../../application/billing.types.js';
import type { BillingSettings } from '../../domain/billing-settings.js';
import {
  AccessPendingError,
  BillingInvalidError,
  CheckoutNotFoundError,
  NotPayableError,
  ChangeNotAllowedError,
  OrganizationNotFoundError,
  PermissionDeniedError,
  PersonNotAuthenticatedError,
  SubscriptionNotFoundError,
  BillingNotConfiguredError,
  BillingPortalNotConfiguredError,
  NoBillingCustomerError,
  CatalogPriceNotFoundError,
  ConfigurationKeyTakenError,
  ConfigurationNotFoundError,
  PriceMappingNotFoundError,
  PriceMismatchError,
  ProviderCredentialsRejectedError,
  ProviderCredentialsInsufficientError,
  WebhookUrlRejectedError,
  ProviderPriceNotFoundError,
  ProviderUnavailableError,
  UnknownProviderError,
  WebhookSignatureError,
} from '../../domain/errors.js';
import type { PriceMapping } from '../../domain/price-mapping.js';
import type { WebhookEvent } from '../../domain/webhook-event.js';
import { BILLING_ERROR_CODES, ORGANIZATION_ID_PREFIX } from './billing.constants.js';
import type {
  BillingSettingsResponse,
  BillingSubscriptionResponse,
  CheckoutResponse,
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

export function toCheckoutResponse(checkout: Checkout): CheckoutResponse {
  const state = checkout.toState();
  return {
    id: state.id,
    organizationId: state.organizationId,
    mode: state.mode,
    status: state.status,
    url: state.url,
    offerName: state.offerName,
    catalogPriceId: state.catalogPriceId,
    quantity: state.quantity,
    amount: state.amount,
    currency: state.currency,
    createdAt: state.createdAt.toISOString(),
    updatedAt: state.updatedAt.toISOString(),
  };
}

export function toBillingSubscriptionResponse(
  subscription: BillingSubscription,
): BillingSubscriptionResponse {
  const state = subscription.toState();
  return {
    id: state.id,
    priceId: state.catalogPriceId,
    quantity: state.quantity,
    pendingChange: state.pendingChange
      ? {
          priceId: state.pendingChange.catalogPriceId,
          quantity: state.pendingChange.quantity,
          effective: state.pendingChange.timing,
          requestedAt: state.pendingChange.requestedAt.toISOString(),
        }
      : null,
    status: state.status,
    currentPeriodStart: state.currentPeriodStart.toISOString(),
    currentPeriodEnd: state.currentPeriodEnd.toISOString(),
    cancelAtPeriodEnd: state.cancelAtPeriodEnd,
    endReason: state.endReason,
    endedAt: state.endedAt?.toISOString() ?? null,
    createdAt: state.createdAt.toISOString(),
  };
}

// Malformed ids are not found, like unknown ones.
export function assertOrganizationId(id: string): void {
  if (!id.startsWith(`${ORGANIZATION_ID_PREFIX}_`) || !ID_PATTERN.test(id)) {
    throw new HttpError(404, BILLING_ERROR_CODES.organizationNotFound, 'Organization not found');
  }
}

export function toBillingHttpError(error: unknown): unknown {
  if (error instanceof ChangeNotAllowedError) {
    return new HttpError(422, BILLING_ERROR_CODES.changeNotAllowed, error.message, {
      details: { reason: error.reason },
    });
  }
  if (error instanceof NotPayableError) {
    return new HttpError(422, BILLING_ERROR_CODES.priceNotPayable, error.message, {
      details: { reason: error.reason },
    });
  }
  if (error instanceof PermissionDeniedError) {
    return new HttpError(403, BILLING_ERROR_CODES.forbidden, error.message, {
      details: { permission: error.permission },
    });
  }
  if (error instanceof PriceMismatchError) {
    return new HttpError(422, BILLING_ERROR_CODES.priceMismatch, error.message, {
      details: { fields: error.fields },
    });
  }
  if (error instanceof ProviderCredentialsInsufficientError) {
    return new HttpError(422, BILLING_ERROR_CODES.credentialsInsufficient, error.message, {
      details: { permissions: error.permissions },
    });
  }
  const statuses: [new (...args: never[]) => Error, number, string][] = [
    [BillingNotConfiguredError, 409, BILLING_ERROR_CODES.billingNotConfigured],
    [BillingPortalNotConfiguredError, 422, BILLING_ERROR_CODES.portalNotConfigured],
    [NoBillingCustomerError, 409, BILLING_ERROR_CODES.noBillingCustomer],
    [UnknownProviderError, 404, BILLING_ERROR_CODES.providerNotFound],
    [ConfigurationNotFoundError, 404, BILLING_ERROR_CODES.configurationNotFound],
    [ConfigurationKeyTakenError, 409, BILLING_ERROR_CODES.configurationKeyTaken],
    [ProviderCredentialsRejectedError, 422, BILLING_ERROR_CODES.credentialsRejected],
    [WebhookUrlRejectedError, 422, BILLING_ERROR_CODES.webhookUrlRejected],
    [ProviderUnavailableError, 502, BILLING_ERROR_CODES.providerUnavailable],
    [CatalogPriceNotFoundError, 404, BILLING_ERROR_CODES.priceNotFound],
    [ProviderPriceNotFoundError, 422, BILLING_ERROR_CODES.providerPriceNotFound],
    [PriceMappingNotFoundError, 404, BILLING_ERROR_CODES.priceMappingNotFound],
    [WebhookSignatureError, 400, BILLING_ERROR_CODES.webhookSignatureInvalid],
    [CheckoutNotFoundError, 404, BILLING_ERROR_CODES.checkoutNotFound],
    [SubscriptionNotFoundError, 404, BILLING_ERROR_CODES.subscriptionNotFound],
    [PersonNotAuthenticatedError, 401, BILLING_ERROR_CODES.sessionInvalid],
    [AccessPendingError, 403, BILLING_ERROR_CODES.accessPending],
    [OrganizationNotFoundError, 404, BILLING_ERROR_CODES.organizationNotFound],
    [BillingInvalidError, 400, BILLING_ERROR_CODES.invalidRequest],
  ];
  const match = statuses.find(([type]) => error instanceof type);
  return match && error instanceof Error ? new HttpError(match[1], match[2], error.message) : error;
}
