import { HttpError } from '@pilo-platform/http';
import { ID_PATTERN } from '@pilo-platform/ids';
import type {
  CatalogSettingsView,
  MigrationResult,
  OfferView,
  OrganizationCatalogView,
  PurchaseView,
  SubscriptionView,
} from '../../application/catalog.types.js';
import {
  PRICE_ID_PREFIX,
  PURCHASE_ID_PREFIX,
  SUBSCRIPTION_ID_PREFIX,
} from '../../domain/catalog.constants.js';
import type { AllocationState } from '../../domain/catalog.types.js';
import {
  AccessPendingError,
  CatalogInvalidError,
  OfferInUseError,
  OfferKeyTakenError,
  OfferNotFoundError,
  OrganizationNotFoundError,
  PermissionDeniedError,
  PersonNotAuthenticatedError,
  PlanAlreadyActiveError,
  PriceNotFoundError,
  PurchaseNotFoundError,
  RevisionNotFoundError,
  SubscriptionEndedError,
  SubscriptionNotFoundError,
} from '../../domain/errors.js';
import type { OfferRevision } from '../../domain/offer-revision.js';
import type { Offer } from '../../domain/offer.js';
import type { Price } from '../../domain/price.js';
import { CATALOG_ERROR_CODES, ORGANIZATION_ID_PREFIX } from './catalog.constants.js';
import type {
  AllocationResponse,
  CatalogSettingsResponse,
  CommerceResponse,
  EntitlementsResponse,
  MigrationResponse,
  OfferResponse,
  PriceResponse,
  PurchaseResponse,
  RevisionResponse,
  SubscriptionResponse,
} from './catalog.types.js';

export function toPriceResponse(price: Price): PriceResponse {
  const { id, type, amount, currency, interval, intervalCount, active, createdAt } =
    price.toState();
  return {
    id,
    type,
    amount,
    currency,
    interval,
    intervalCount,
    active,
    createdAt: createdAt.toISOString(),
  };
}

export function toRevisionResponse(revision: OfferRevision): RevisionResponse {
  const { number, entitlements, allocations, createdAt } = revision.toState();
  return { number, entitlements, allocations, createdAt: createdAt.toISOString() };
}

export function toOfferResponse(view: OfferView): OfferResponse {
  const { id, key, name, kind, active, currentRevision, createdAt, updatedAt } =
    view.offer.toState();
  return {
    id,
    key,
    name,
    kind,
    active,
    currentRevision,
    revisions: view.revisions.map(toRevisionResponse),
    prices: view.prices.map(toPriceResponse),
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
}

export function toMigrationResponse(result: MigrationResult): MigrationResponse {
  return result;
}

export function toCatalogSettingsResponse(view: CatalogSettingsView): CatalogSettingsResponse {
  const { defaultPlan, upgradeTiming, downgradeTiming, updatedAt } = view.settings.toState();
  return {
    defaultPlan:
      defaultPlan && view.defaultPlanOfferKey
        ? { offerKey: view.defaultPlanOfferKey, priceId: defaultPlan.priceId }
        : null,
    upgradeTiming,
    downgradeTiming,
    updatedAt: updatedAt?.toISOString() ?? null,
  };
}

function offerSummary(offer: Offer) {
  const { key, name, kind } = offer.toState();
  return { key, name, kind };
}

export function toSubscriptionResponse(view: SubscriptionView): SubscriptionResponse {
  const state = view.subscription.toState();
  return {
    id: state.id,
    organizationId: state.organizationId,
    offer: offerSummary(view.offer),
    revision: view.revision.number,
    price: toPriceResponse(view.price),
    quantity: state.quantity,
    status: state.status,
    startedAt: state.startedAt.toISOString(),
    currentPeriod: {
      start: state.currentPeriodStart.toISOString(),
      end: state.currentPeriodEnd.toISOString(),
    },
    pendingChange:
      view.pendingChange && state.pendingChange
        ? {
            offer: offerSummary(view.pendingChange.offer),
            revision: view.pendingChange.revision.number,
            price: toPriceResponse(view.pendingChange.price),
            quantity: state.pendingChange.quantity,
            effectiveAt: state.pendingChange.effectiveAt.toISOString(),
          }
        : null,
    canceledAt: state.canceledAt?.toISOString() ?? null,
    endsAt: state.endsAt?.toISOString() ?? null,
  };
}

export function toPurchaseResponse(view: PurchaseView): PurchaseResponse {
  const state = view.purchase.toState();
  return {
    id: state.id,
    organizationId: state.organizationId,
    offer: offerSummary(view.offer),
    revision: view.revision.number,
    price: toPriceResponse(view.price),
    quantity: state.quantity,
    status: state.status,
    purchasedAt: state.purchasedAt.toISOString(),
    refundedAt: state.refundedAt?.toISOString() ?? null,
  };
}

export function toAllocationResponse(allocation: AllocationState): AllocationResponse {
  return {
    id: allocation.id,
    unit: allocation.unit,
    amount: allocation.amount,
    reason: allocation.reason,
    periodStart: allocation.periodStart.toISOString(),
    periodEnd: allocation.periodEnd?.toISOString() ?? null,
    expiresAt: allocation.expiresAt?.toISOString() ?? null,
    subscriptionId: allocation.subscriptionId,
    purchaseId: allocation.purchaseId,
  };
}

export function toEntitlementsResponse(view: OrganizationCatalogView): EntitlementsResponse {
  return {
    entitlements: view.entitlements,
    plan: view.plan
      ? {
          key: view.plan.offer.key,
          name: view.plan.offer.toState().name,
          revision: view.plan.revision.number,
        }
      : null,
  };
}

export function toCommerceResponse(view: OrganizationCatalogView): CommerceResponse {
  return {
    ...toEntitlementsResponse(view),
    subscriptions: view.subscriptions.map(toSubscriptionResponse),
    purchases: view.purchases.map(toPurchaseResponse),
    allocations: view.allocations.map(toAllocationResponse),
  };
}

function hasPrefix(id: string, prefix: string): boolean {
  return id.startsWith(`${prefix}_`) && ID_PATTERN.test(id);
}

// Malformed ids are not found, like unknown ones.
export function assertId(
  kind: 'organization' | 'subscription' | 'purchase' | 'price',
  id: string,
): void {
  const rules = {
    organization: [
      ORGANIZATION_ID_PREFIX,
      CATALOG_ERROR_CODES.organizationNotFound,
      'Organization not found',
    ],
    subscription: [
      SUBSCRIPTION_ID_PREFIX,
      CATALOG_ERROR_CODES.subscriptionNotFound,
      'Subscription not found',
    ],
    purchase: [PURCHASE_ID_PREFIX, CATALOG_ERROR_CODES.purchaseNotFound, 'Purchase not found'],
    price: [PRICE_ID_PREFIX, CATALOG_ERROR_CODES.priceNotFound, 'Price not found'],
  } as const;
  const [prefix, code, message] = rules[kind];
  if (!hasPrefix(id, prefix)) {
    throw new HttpError(404, code, message);
  }
}

export function toCatalogHttpError(error: unknown): unknown {
  const statuses: [new (...args: never[]) => Error, number, string][] = [
    [PersonNotAuthenticatedError, 401, CATALOG_ERROR_CODES.sessionInvalid],
    [AccessPendingError, 403, CATALOG_ERROR_CODES.accessPending],
    [OrganizationNotFoundError, 404, CATALOG_ERROR_CODES.organizationNotFound],
    [OfferNotFoundError, 404, CATALOG_ERROR_CODES.offerNotFound],
    [OfferKeyTakenError, 409, CATALOG_ERROR_CODES.offerKeyTaken],
    [OfferInUseError, 409, CATALOG_ERROR_CODES.offerInUse],
    [RevisionNotFoundError, 404, CATALOG_ERROR_CODES.revisionNotFound],
    [PriceNotFoundError, 404, CATALOG_ERROR_CODES.priceNotFound],
    [SubscriptionNotFoundError, 404, CATALOG_ERROR_CODES.subscriptionNotFound],
    [SubscriptionEndedError, 409, CATALOG_ERROR_CODES.subscriptionEnded],
    [PurchaseNotFoundError, 404, CATALOG_ERROR_CODES.purchaseNotFound],
    [PlanAlreadyActiveError, 409, CATALOG_ERROR_CODES.planAlreadyActive],
    [CatalogInvalidError, 400, CATALOG_ERROR_CODES.invalidRequest],
  ];
  if (error instanceof PermissionDeniedError) {
    return new HttpError(403, CATALOG_ERROR_CODES.forbidden, error.message, {
      details: { permission: error.permission },
    });
  }
  const match = statuses.find(([type]) => error instanceof type);
  return match && error instanceof Error ? new HttpError(match[1], match[2], error.message) : error;
}
