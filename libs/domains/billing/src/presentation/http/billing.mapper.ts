import { discountApplies } from '../../domain/revenue.js';
import { HttpError, toCsv } from '@pilo/http';
import { ID_PATTERN } from '@pilo/ids';
import type { BillingSubscription } from '../../domain/billing-subscription.js';
import type { Checkout } from '../../domain/checkout.js';
import type {
  ProviderConfigurationView,
  ProviderView,
  RetiredProviderConfiguration,
  Analytics,
  SalesCheckoutPage,
  SalesCheckoutView,
  DiscountView,
  PromotionCodeView,
  CheckoutLinkView,
  ResolvedCheckoutLink,
  ProductTaxCodesView,
  ImportReport,
  ProviderCatalogProductView,
  PublicationReport,
  TaxHandlingView,
} from '../../application/billing.types.js';
import type { BillingSettings } from '../../domain/billing-settings.js';
import {
  AccessPendingError,
  BillingInvalidError,
  CheckoutNotFoundError,
  NotPayableError,
  SalesExportTooLargeError,
  AnalyticsRangeError,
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
  ConfigurationActiveError,
  ConfigurationInUseError,
  ConfigurationRetiredError,
  PriceMappingNotFoundError,
  PriceMismatchError,
  DiscountNotFoundError,
  DiscountArchivedError,
  DiscountProductNotFoundError,
  PromotionCodeInvalidError,
  PromotionCodeNotFoundError,
  PromotionCodeArchivedError,
  PromotionCodeTakenError,
  CheckoutLinkArchivedError,
  CheckoutLinkNotFoundError,
  CheckoutLinkUnusableError,
  CatalogEntryRefusedError,
  ProviderCredentialsRejectedError,
  ProviderCredentialsInsufficientError,
  WebhookUrlRejectedError,
  ProviderPriceNotFoundError,
  ProviderUnavailableError,
  UnknownProviderError,
  WebhookEventNotFailedError,
  WebhookEventNotFoundError,
  WebhookSignatureError,
  CatalogProductNotFoundError,
  PriceNotPublishableError,
  PriceNotRepresentableError,
  PriceTaxBehaviorMismatchError,
  ProductTaxCodeInvalidError,
  ProductTaxCodeRequiredError,
  ProviderObjectConflictError,
  TaxBehaviorConflictError,
  TaxNotConfiguredAtProviderError,
} from '../../domain/errors.js';
import type { PriceMapping } from '../../domain/price-mapping.js';
import type { WebhookEvent } from '../../domain/webhook-event.js';
import {
  ANALYTICS_RANGE_ERROR_CODES,
  BILLING_ERROR_CODES,
  ORGANIZATION_ID_PREFIX,
  SALES_CHECKOUT_CSV_COLUMNS,
} from './billing.constants.js';
import type {
  BillingSettingsResponse,
  BillingSubscriptionResponse,
  CheckoutResponse,
  PriceMappingResponse,
  PricePublicationResponse,
  ImportReportResponse,
  PriceImportResponse,
  ProviderCatalogProductResponse,
  ProductTaxCodesResponse,
  PublicationReportResponse,
  TaxHandlingResponse,
  ProviderConfigurationResponse,
  ProviderResponse,
  RetiredConfigurationResponse,
  AnalyticsResponse,
  SalesCheckoutListResponse,
  WebhookEventResponse,
  DiscountResponse,
  PromotionCodeResponse,
  CheckoutLinkResponse,
  ResolvedCheckoutLinkResponse,
} from './billing.types.js';

export function toProviderResponse(view: ProviderView): ProviderResponse {
  return view;
}

export function toProviderConfigurationResponse(
  view: ProviderConfigurationView,
): ProviderConfigurationResponse {
  return {
    ...view,
    createdAt: view.createdAt.toISOString(),
    deactivatedAt: view.deactivatedAt?.toISOString() ?? null,
    retiredAt: view.retiredAt?.toISOString() ?? null,
  };
}

export function toRetiredConfigurationResponse(
  view: RetiredProviderConfiguration,
): RetiredConfigurationResponse {
  return {
    ...toProviderConfigurationResponse(view),
    webhookEndpointLeft: view.webhookEndpointLeft,
  };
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
    productName: state.productName,
    catalogPriceId: state.catalogPriceId,
    quantity: state.quantity,
    interval: state.interval,
    intervalCount: state.intervalCount,
    amount: state.amount,
    currency: state.currency,
    promotionCode: state.promotionCode,
    discountAmount: state.discountAmount,
    trialDays: state.trialDays,
    createdAt: state.createdAt.toISOString(),
    updatedAt: state.updatedAt.toISOString(),
  };
}

// The Sales checkouts as a CSV file (#217): one row per checkout, in the list's order. The
// payment URL never leaves the API.
export function toSalesCheckoutsCsv(views: SalesCheckoutView[]): string {
  return toCsv(
    SALES_CHECKOUT_CSV_COLUMNS,
    views.map(({ checkout, organization }) => {
      const state = checkout.toState();
      return [
        state.id,
        organization.id,
        organization.name,
        organization.ownerEmail,
        state.status,
        state.mode,
        state.productName,
        state.catalogPriceId,
        state.interval,
        state.intervalCount,
        state.quantity,
        state.amount,
        state.currency,
        state.promotionCode,
        state.discountAmount,
        state.trialDays,
        state.externalSessionId,
        state.externalPaymentId,
        state.createdAt.toISOString(),
        state.updatedAt.toISOString(),
      ];
    }),
  );
}

export function toSalesCheckoutListResponse(page: SalesCheckoutPage): SalesCheckoutListResponse {
  return {
    items: page.items.map(({ checkout, organization }) => {
      const {
        organizationId: _organizationId,
        url: _url,
        ...response
      } = toCheckoutResponse(checkout);
      const state = checkout.toState();
      return {
        ...response,
        organization,
        externalSessionId: state.externalSessionId,
        externalPaymentId: state.externalPaymentId,
        taxHandling: state.taxHandling,
        priceTaxBehavior: state.priceTaxBehavior,
        taxAmount: state.taxAmount,
      };
    }),
    pageInfo: { nextCursor: page.next },
    counts: page.counts,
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
    cancellation:
      state.cancellationReason || state.cancellationComment
        ? { reason: state.cancellationReason, comment: state.cancellationComment }
        : null,
    endReason: state.endReason,
    endedAt: state.endedAt?.toISOString() ?? null,
    trialEndsAt: state.trialEndsAt?.toISOString() ?? null,
    discount: state.discount
      ? {
          discountId: state.discount.discountId,
          percentOff: state.discount.percentOff,
          amountOff: state.discount.amountOff,
          currency: state.discount.currency,
          endsAt: state.discount.endsAt?.toISOString() ?? null,
          active: discountApplies(state),
        }
      : null,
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
  if (error instanceof AnalyticsRangeError) {
    return new HttpError(400, ANALYTICS_RANGE_ERROR_CODES[error.reason], error.message);
  }
  if (error instanceof SalesExportTooLargeError) {
    return new HttpError(422, BILLING_ERROR_CODES.salesExportTooLarge, error.message, {
      details: { max: error.max },
    });
  }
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
  if (error instanceof PromotionCodeInvalidError) {
    return new HttpError(422, BILLING_ERROR_CODES.promotionCodeInvalid, error.message, {
      details: { reason: error.reason },
    });
  }
  if (error instanceof CheckoutLinkUnusableError) {
    return new HttpError(422, BILLING_ERROR_CODES.checkoutLinkUnusable, error.message, {
      details: { reason: error.reason },
    });
  }
  if (error instanceof DiscountProductNotFoundError) {
    return new HttpError(422, BILLING_ERROR_CODES.productNotFound, error.message, {
      details: { productIds: error.productIds },
    });
  }
  if (error instanceof PriceMismatchError) {
    return new HttpError(422, BILLING_ERROR_CODES.priceMismatch, error.message, {
      details: { fields: error.fields, differences: error.differences },
    });
  }
  if (error instanceof ConfigurationInUseError) {
    return new HttpError(409, BILLING_ERROR_CODES.configurationInUse, error.message, {
      details: { subscriptions: error.subscriptions, checkouts: error.checkouts },
    });
  }
  if (error instanceof ProviderCredentialsInsufficientError) {
    return new HttpError(422, BILLING_ERROR_CODES.credentialsInsufficient, error.message, {
      details: { permissions: error.permissions },
    });
  }
  if (error instanceof PriceNotPublishableError) {
    return new HttpError(422, BILLING_ERROR_CODES.priceNotPublishable, error.message, {
      details: { reason: error.reason },
    });
  }
  if (error instanceof PriceNotRepresentableError) {
    return new HttpError(422, BILLING_ERROR_CODES.priceNotRepresentable, error.message, {
      details: { field: error.field },
    });
  }
  if (error instanceof ProviderObjectConflictError) {
    return new HttpError(409, BILLING_ERROR_CODES.providerObjectConflict, error.message, {
      details: { object: error.object },
    });
  }
  if (error instanceof PriceTaxBehaviorMismatchError) {
    return new HttpError(422, BILLING_ERROR_CODES.priceTaxBehaviorMismatch, error.message, {
      details: { expected: error.expected, actual: error.actual },
    });
  }
  if (error instanceof TaxNotConfiguredAtProviderError) {
    return new HttpError(422, BILLING_ERROR_CODES.taxNotConfiguredAtProvider, error.message, {
      details: { missing: error.missing },
    });
  }
  if (error instanceof TaxBehaviorConflictError) {
    return new HttpError(409, BILLING_ERROR_CODES.taxBehaviorConflict, error.message, {
      details: { catalogPriceIds: error.catalogPriceIds },
    });
  }
  if (error instanceof ProductTaxCodeInvalidError) {
    return new HttpError(422, BILLING_ERROR_CODES.productTaxCodeInvalid, error.message, {
      details: { taxCode: error.taxCode },
    });
  }
  if (error instanceof CatalogEntryRefusedError) {
    return new HttpError(422, BILLING_ERROR_CODES.catalogEntryRefused, error.message, {
      details: { reason: error.reason },
    });
  }
  if (error instanceof ProductTaxCodeRequiredError) {
    return new HttpError(422, BILLING_ERROR_CODES.productTaxCodeRequired, error.message, {
      details: { productId: error.catalogProductId, taxCode: error.taxCode },
    });
  }
  const statuses: [new (...args: never[]) => Error, number, string][] = [
    [BillingNotConfiguredError, 409, BILLING_ERROR_CODES.billingNotConfigured],
    [BillingPortalNotConfiguredError, 422, BILLING_ERROR_CODES.portalNotConfigured],
    [NoBillingCustomerError, 409, BILLING_ERROR_CODES.noBillingCustomer],
    [UnknownProviderError, 404, BILLING_ERROR_CODES.providerNotFound],
    [ConfigurationNotFoundError, 404, BILLING_ERROR_CODES.configurationNotFound],
    [ConfigurationKeyTakenError, 409, BILLING_ERROR_CODES.configurationKeyTaken],
    [ConfigurationActiveError, 409, BILLING_ERROR_CODES.configurationActive],
    [ConfigurationRetiredError, 404, BILLING_ERROR_CODES.configurationNotFound],
    [ProviderCredentialsRejectedError, 422, BILLING_ERROR_CODES.credentialsRejected],
    [WebhookUrlRejectedError, 422, BILLING_ERROR_CODES.webhookUrlRejected],
    [ProviderUnavailableError, 502, BILLING_ERROR_CODES.providerUnavailable],
    [CatalogPriceNotFoundError, 404, BILLING_ERROR_CODES.priceNotFound],
    [CatalogProductNotFoundError, 404, BILLING_ERROR_CODES.productNotFound],
    [ProviderPriceNotFoundError, 422, BILLING_ERROR_CODES.providerPriceNotFound],
    [PriceMappingNotFoundError, 404, BILLING_ERROR_CODES.priceMappingNotFound],
    [WebhookSignatureError, 400, BILLING_ERROR_CODES.webhookSignatureInvalid],
    [WebhookEventNotFoundError, 404, BILLING_ERROR_CODES.webhookEventNotFound],
    [WebhookEventNotFailedError, 409, BILLING_ERROR_CODES.webhookEventNotFailed],
    [CheckoutNotFoundError, 404, BILLING_ERROR_CODES.checkoutNotFound],
    [SubscriptionNotFoundError, 404, BILLING_ERROR_CODES.subscriptionNotFound],
    [PersonNotAuthenticatedError, 401, BILLING_ERROR_CODES.sessionInvalid],
    [AccessPendingError, 403, BILLING_ERROR_CODES.accessPending],
    [OrganizationNotFoundError, 404, BILLING_ERROR_CODES.organizationNotFound],
    [DiscountNotFoundError, 404, BILLING_ERROR_CODES.discountNotFound],
    [DiscountArchivedError, 409, BILLING_ERROR_CODES.discountArchived],
    [PromotionCodeNotFoundError, 404, BILLING_ERROR_CODES.promotionCodeNotFound],
    [PromotionCodeArchivedError, 409, BILLING_ERROR_CODES.promotionCodeArchived],
    [PromotionCodeTakenError, 409, BILLING_ERROR_CODES.promotionCodeTaken],
    [CheckoutLinkNotFoundError, 404, BILLING_ERROR_CODES.checkoutLinkNotFound],
    [CheckoutLinkArchivedError, 409, BILLING_ERROR_CODES.checkoutLinkArchived],
    [BillingInvalidError, 400, BILLING_ERROR_CODES.invalidRequest],
  ];
  const match = statuses.find(([type]) => error instanceof type);
  return match && error instanceof Error ? new HttpError(match[1], match[2], error.message) : error;
}

export function toAnalyticsResponse(analytics: Analytics): AnalyticsResponse {
  return {
    ...analytics,
    from: analytics.from.toISOString(),
    to: analytics.to.toISOString(),
    previousFrom: analytics.previousFrom.toISOString(),
    series: analytics.series.map((point) => ({ ...point, start: point.start.toISOString() })),
  };
}

function isoOrNull(date: Date | null): string | null {
  return date === null ? null : date.toISOString();
}

export function toPromotionCodeResponse(view: PromotionCodeView): PromotionCodeResponse {
  const { codeKey: _codeKey, ...state } = view.code.toState();
  return {
    ...state,
    redemptions: view.redemptions,
    expiresAt: isoOrNull(state.expiresAt),
    status: state.archivedAt === null ? 'ACTIVE' : 'ARCHIVED',
    archivedAt: isoOrNull(state.archivedAt),
    createdAt: state.createdAt.toISOString(),
    updatedAt: state.updatedAt.toISOString(),
  };
}

export function toCheckoutLinkResponse(view: CheckoutLinkView): CheckoutLinkResponse {
  const { catalogPriceId, ...state } = view.link.toState();
  return {
    ...state,
    priceId: catalogPriceId,
    url: view.url,
    promotionCode: view.promotionCode,
    expiresAt: isoOrNull(state.expiresAt),
    status: state.archivedAt === null ? 'ACTIVE' : 'ARCHIVED',
    archivedAt: isoOrNull(state.archivedAt),
    createdAt: state.createdAt.toISOString(),
    updatedAt: state.updatedAt.toISOString(),
  };
}

export function toResolvedCheckoutLinkResponse(
  resolved: ResolvedCheckoutLink,
): ResolvedCheckoutLinkResponse {
  const { offer, discount } = resolved;
  const { token, quantity } = resolved.link.toState();
  return {
    token,
    usable: resolved.refusal === null,
    reason: resolved.refusal,
    promotionCodeReason: resolved.promotionCodeRefusal,
    product: offer ? { id: offer.productId, key: offer.productKey } : null,
    price: offer
      ? {
          id: offer.priceId,
          type: offer.type,
          amount: offer.amount,
          currency: offer.currency,
          interval: offer.interval,
          intervalCount: offer.intervalCount,
          trialDays: offer.trialDays,
          market: offer.marketKey,
        }
      : null,
    quantity,
    promotionCode: resolved.promotionCode,
    discount: discount
      ? {
          percentOff: discount.percentOff,
          amountOff: discount.amountOff,
          currency: discount.currency,
          duration: discount.duration,
          durationMonths: discount.durationMonths,
        }
      : null,
    subtotal: resolved.subtotal,
    discountAmount: resolved.discountAmount,
    total: resolved.total,
  };
}

export function toDiscountResponse(view: DiscountView): DiscountResponse {
  const state = view.discount.toState();
  return {
    ...state,
    expiresAt: isoOrNull(state.expiresAt),
    status: view.discount.status,
    archivedAt: isoOrNull(state.archivedAt),
    createdAt: state.createdAt.toISOString(),
    updatedAt: state.updatedAt.toISOString(),
    redemptions: view.redemptions.get(state.id) ?? { redeemed: 0, reserved: 0 },
    codes: view.codes.map((code) =>
      toPromotionCodeResponse({
        code,
        redemptions: view.redemptions.get(code.id) ?? { redeemed: 0, reserved: 0 },
      }),
    ),
  };
}

export function toPublicationReportResponse(report: PublicationReport): PublicationReportResponse {
  const count = (outcome: PricePublicationResponse['outcome']) =>
    report.items.filter((item) => item.outcome === outcome).length;
  return {
    items: report.items.map((item) => {
      const failure = item.error === null ? null : toBillingHttpError(item.error);
      return {
        catalogPriceId: item.catalogPriceId,
        productId: item.catalogProductId,
        outcome: item.outcome,
        reason: item.reason,
        mapping: item.mapping ? toPriceMappingResponse(item.mapping) : null,
        error:
          failure instanceof HttpError
            ? {
                code: failure.code,
                message: failure.message,
                ...(failure.details === undefined ? {} : { details: failure.details }),
              }
            : null,
      };
    }),
    counts: {
      published: count('PUBLISHED'),
      unchanged: count('UNCHANGED'),
      skipped: count('SKIPPED'),
      failed: count('FAILED'),
    },
  };
}

function toItemError(error: unknown): PriceImportResponse['error'] {
  const failure = error === null ? null : toBillingHttpError(error);
  return failure instanceof HttpError
    ? {
        code: failure.code,
        message: failure.message,
        ...(failure.details === undefined ? {} : { details: failure.details }),
      }
    : null;
}

export function toProviderCatalogProductResponse(
  product: ProviderCatalogProductView,
): ProviderCatalogProductResponse {
  const { catalogProductId, prices, ...details } = product;
  return {
    ...details,
    productId: catalogProductId,
    // Named field by field: what the adapter reads to classify a price (its shape, Pilo's mark)
    // is not part of the contract.
    prices: prices.map((price) => ({
      externalPriceId: price.externalPriceId,
      type: price.type,
      amount: price.amount,
      currency: price.currency,
      interval: price.interval,
      intervalCount: price.intervalCount,
      active: price.active,
      taxBehavior: price.taxBehavior,
      status: price.status,
      linkedTo: price.linkedTo.map((linked) => ({
        catalogPriceId: linked.catalogPriceId,
        productId: linked.catalogProductId,
      })),
      importable: price.importable,
      reason: price.reason,
    })),
  };
}

export function toImportReportResponse(report: ImportReport): ImportReportResponse {
  const count = (outcome: PriceImportResponse['outcome']) =>
    report.items.filter((item) => item.outcome === outcome).length;
  return {
    items: report.items.map((item) => ({
      externalProductId: item.externalProductId,
      externalPriceId: item.externalPriceId,
      outcome: item.outcome,
      reason: item.reason,
      productId: item.catalogProductId,
      catalogPriceId: item.catalogPriceId,
      mapping: item.mapping ? toPriceMappingResponse(item.mapping) : null,
      error: toItemError(item.error),
    })),
    products: report.products.map(({ catalogProductId, ...product }) => ({
      ...product,
      productId: catalogProductId,
    })),
    counts: {
      imported: count('IMPORTED'),
      unchanged: count('UNCHANGED'),
      skipped: count('SKIPPED'),
      failed: count('FAILED'),
    },
  };
}

export function toTaxHandlingResponse(view: TaxHandlingView): TaxHandlingResponse {
  return view;
}

export function toProductTaxCodesResponse(view: ProductTaxCodesView): ProductTaxCodesResponse {
  return view;
}
