import { HttpError, toCsv } from '@pilo/http';
import { ID_PATTERN } from '@pilo/ids';
import type {
  CatalogEntry,
  SalesPurchasePage,
  SalesPurchaseView,
  SalesSubscriptionPage,
  SalesSubscriptionView,
  CatalogSettingsView,
  MigrationPreview,
  MigrationResult,
  ProductView,
  AdminCommerceView,
  OrganizationCatalogView,
  PriceView,
  ProductCustomersView,
  PurchaseView,
  SubscriptionDiscount,
  SubscriptionView,
} from '../../application/catalog.types.js';
import type { Market } from '../../domain/market.js';
import type { ProductGroup } from '../../domain/product-group.js';
import type { ProductTranslation } from '../../domain/product-translation.js';
import {
  PRICE_ID_PREFIX,
  PURCHASE_ID_PREFIX,
  SUBSCRIPTION_ID_PREFIX,
} from '../../domain/catalog.constants.js';
import type { AllocationState, SubscriptionState } from '../../domain/catalog.types.js';
import {
  AccessPendingError,
  CatalogInvalidError,
  GroupAlreadyActiveError,
  MarketKeyTakenError,
  MarketNotFoundError,
  ProductGroupInUseError,
  ProductGroupKeyTakenError,
  ProductGroupNotFoundError,
  ProductInUseError,
  ProductKeyTakenError,
  ProductNotFoundError,
  OrganizationNotFoundError,
  PermissionDeniedError,
  PersonNotAuthenticatedError,
  PriceCadenceTakenError,
  PriceNotFoundError,
  PurchaseNotFoundError,
  RevisionNotFoundError,
  SalesExportTooLargeError,
  SubscriptionBillingManagedError,
  SubscriptionEndedError,
  SubscriptionNotFoundError,
  TranslationNotFoundError,
} from '../../domain/errors.js';
import type { ProductRevision } from '../../domain/product-revision.js';
import type { Product } from '../../domain/product.js';
import {
  CATALOG_ERROR_CODES,
  ORGANIZATION_ID_PREFIX,
  SALES_PURCHASE_CSV_COLUMNS,
  SALES_SUBSCRIPTION_CSV_COLUMNS,
} from './catalog.constants.js';
import type {
  AllocationResponse,
  SalesPurchaseListResponse,
  SalesSubscriptionListResponse,
  CatalogEntryResponse,
  CatalogSettingsResponse,
  GroupResponse,
  MarketResponse,
  TranslationResponse,
  CommerceResponse,
  EntitlementsResponse,
  MigrationPreviewResponse,
  MigrationResponse,
  ProductCustomersResponse,
  ProductResponse,
  PriceResponse,
  PurchaseResponse,
  RevisionResponse,
  SubscriptionResponse,
} from './catalog.types.js';

export function toPriceResponse(view: PriceView): PriceResponse {
  const {
    id,
    type,
    amount,
    currency,
    interval,
    intervalCount,
    trialDays,
    active,
    metadata,
    createdAt,
  } = view.price.toState();
  return {
    id,
    market: view.market?.key ?? null,
    type,
    amount,
    currency,
    interval,
    intervalCount,
    trialDays,
    active,
    metadata,
    createdAt: createdAt.toISOString(),
  };
}

export function toTranslationResponse(translation: ProductTranslation): TranslationResponse {
  const { locale, name, shortDescription, description, highlights, updatedAt } =
    translation.toState();
  return {
    locale,
    name,
    shortDescription,
    description,
    highlights,
    updatedAt: updatedAt.toISOString(),
  };
}

export function toRevisionResponse(
  revision: ProductRevision,
  translations: ProductTranslation[] = [],
): RevisionResponse {
  const { number, entitlements, allocations, createdAt } = revision.toState();
  return {
    number,
    translations: translations
      .filter((translation) => translation.revisionId === revision.id)
      .map(toTranslationResponse),
    entitlements,
    allocations,
    createdAt: createdAt.toISOString(),
  };
}

export function toProductResponse(view: ProductView): ProductResponse {
  const {
    id,
    key,
    name,
    kind,
    active,
    visibility,
    currentRevision,
    metadata,
    createdAt,
    updatedAt,
  } = view.product.toState();
  return {
    id,
    key,
    name,
    kind,
    group: view.group?.key ?? null,
    active,
    visibility,
    currentRevision,
    metadata,
    revisions: view.revisions.map((revision) => toRevisionResponse(revision, view.translations)),
    prices: view.prices.map(toPriceResponse),
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
}

export function toProductCustomersResponse(view: ProductCustomersView): ProductCustomersResponse {
  const { key, currentRevision } = view.product.toState();
  return {
    product: key,
    organizations: view.organizations,
    revisions: view.revisions.map(({ revision, ...counts }) => ({
      revision: revision.number,
      current: revision.number === currentRevision,
      ...counts,
    })),
    prices: view.prices.map(({ price, ...counts }) => ({ priceId: price.id, ...counts })),
  };
}

export function toMigrationPreviewResponse(preview: MigrationPreview): MigrationPreviewResponse {
  return {
    ...preview,
    moves: preview.moves.map(({ replaces, effectiveAt, ...move }) => ({
      ...move,
      effectiveAt: effectiveAt.toISOString(),
      replacesScheduledChange: replaces !== null,
    })),
  };
}

export function toMigrationResponse(result: MigrationResult): MigrationResponse {
  return result;
}

export function toCatalogSettingsResponse(view: CatalogSettingsView): CatalogSettingsResponse {
  const { defaultLocale, supportedLocales, upgradeTiming, downgradeTiming, updatedAt } =
    view.settings.toState();
  return {
    primaryGroupKey: view.primaryGroupKey,
    defaultLocale,
    supportedLocales,
    upgradeTiming,
    downgradeTiming,
    updatedAt: updatedAt?.toISOString() ?? null,
  };
}

export function toGroupResponse(
  group: ProductGroup,
  productKeys: Map<string, string>,
): GroupResponse {
  const { key, name, selection, defaultProductId, defaultPriceId, createdAt, updatedAt } =
    group.toState();
  return {
    key,
    name,
    selection,
    defaultProduct:
      defaultProductId && defaultPriceId
        ? {
            productKey: productKeys.get(defaultProductId) ?? defaultProductId,
            priceId: defaultPriceId,
          }
        : null,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
}

export function toMarketResponse(market: Market): MarketResponse {
  const { key, name, countries, currency, active, createdAt, updatedAt } = market.toState();
  return {
    key,
    name,
    countries,
    currency,
    active,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
}

export function toCatalogEntryResponse(entry: CatalogEntry): CatalogEntryResponse {
  const translation = entry.translation?.toState() ?? null;
  const { entitlements, allocations } = entry.revision.toState();
  return {
    key: entry.product.key,
    kind: entry.product.kind,
    group: entry.group ? { key: entry.group.key, selection: entry.group.selection } : null,
    revision: entry.revision.number,
    locale: translation?.locale ?? null,
    name: translation?.name ?? entry.product.toState().name,
    shortDescription: translation?.shortDescription ?? null,
    description: translation?.description ?? null,
    highlights: translation?.highlights ?? [],
    entitlements,
    allocations,
    metadata: entry.product.toState().metadata,
    prices: entry.prices.map(toPriceResponse),
  };
}

function productSummary(product: Product) {
  const { key, name, kind } = product.toState();
  return { key, name, kind };
}

export function toSubscriptionResponse(view: SubscriptionView): SubscriptionResponse {
  const state = view.subscription.toState();
  return {
    id: state.id,
    organizationId: state.organizationId,
    product: productSummary(view.product),
    revision: view.revision.number,
    price: toPriceResponse(view.price),
    quantity: state.quantity,
    status: state.status,
    management: state.management,
    startedAt: state.startedAt.toISOString(),
    currentPeriod: {
      start: state.currentPeriodStart.toISOString(),
      end: state.currentPeriodEnd.toISOString(),
    },
    pendingChange:
      view.pendingChange && state.pendingChange
        ? {
            product: productSummary(view.pendingChange.product),
            revision: view.pendingChange.revision.number,
            price: toPriceResponse(view.pendingChange.price),
            quantity: state.pendingChange.quantity,
            effectiveAt: state.pendingChange.effectiveAt.toISOString(),
          }
        : null,
    canceledAt: state.canceledAt?.toISOString() ?? null,
    cancellation: cancellationOf(state),
    endsAt: state.endsAt?.toISOString() ?? null,
    trialEndsAt: state.trialEndsAt?.toISOString() ?? null,
  };
}

export function toSalesSubscriptionListResponse(
  page: SalesSubscriptionPage,
): SalesSubscriptionListResponse {
  return {
    items: page.items.map((view) => {
      const {
        organizationId: _organizationId,
        status: _status,
        ...subscription
      } = toSubscriptionResponse(view);
      return {
        ...subscription,
        organization: view.organization,
        status: view.status,
        renewsAt: view.renewsAt?.toISOString() ?? null,
        graceEndsAt: view.graceEndsAt?.toISOString() ?? null,
        discount: toSubscriptionDiscountResponse(view.discount),
      };
    }),
    pageInfo: { nextCursor: page.next },
    counts: page.counts,
  };
}

// The Sales subscriptions as a CSV file (#217): one row per subscription, in the list's order.
export function toSalesSubscriptionsCsv(views: SalesSubscriptionView[]): string {
  return toCsv(
    SALES_SUBSCRIPTION_CSV_COLUMNS,
    views.map((view) => {
      const state = view.subscription.toState();
      const price = view.price.price.toState();
      const product = view.product.toState();
      return [
        state.id,
        view.organization.id,
        view.organization.name,
        view.organization.ownerEmail,
        product.key,
        product.name,
        view.status,
        state.management,
        price.id,
        price.amount,
        price.currency,
        price.interval,
        price.intervalCount,
        state.quantity,
        state.startedAt.toISOString(),
        state.currentPeriodStart.toISOString(),
        state.currentPeriodEnd.toISOString(),
        view.renewsAt?.toISOString() ?? null,
        state.trialEndsAt?.toISOString() ?? null,
        state.canceledAt?.toISOString() ?? null,
        state.endsAt?.toISOString() ?? null,
        view.graceEndsAt?.toISOString() ?? null,
        view.discount?.promotionCode ?? null,
        view.discount?.percentOff ?? null,
        view.discount?.amountOff ?? null,
        view.discount?.endsAt?.toISOString() ?? null,
      ];
    }),
  );
}

// The Sales purchases as a CSV file (#217): one row per purchase, in the list's order.
export function toSalesPurchasesCsv(views: SalesPurchaseView[]): string {
  return toCsv(
    SALES_PURCHASE_CSV_COLUMNS,
    views.map((view) => {
      const state = view.purchase.toState();
      const price = view.price.price.toState();
      const product = view.product.toState();
      return [
        state.id,
        view.organization.id,
        view.organization.name,
        view.organization.ownerEmail,
        product.key,
        product.name,
        state.status,
        view.management,
        price.id,
        price.amount,
        price.currency,
        state.quantity,
        state.purchasedAt.toISOString(),
        state.refundedAt?.toISOString() ?? null,
      ];
    }),
  );
}

export function toSalesPurchaseListResponse(page: SalesPurchasePage): SalesPurchaseListResponse {
  return {
    items: page.items.map((view) => {
      const { organizationId: _organizationId, ...purchase } = toPurchaseResponse(view);
      return { ...purchase, organization: view.organization };
    }),
    pageInfo: { nextCursor: page.next },
    counts: page.counts,
  };
}

export function toPurchaseResponse(view: PurchaseView): PurchaseResponse {
  const state = view.purchase.toState();
  return {
    id: state.id,
    organizationId: state.organizationId,
    product: productSummary(view.product),
    revision: view.revision.number,
    price: toPriceResponse(view.price),
    quantity: state.quantity,
    status: state.status,
    // A purchase billing recorded carries its checkout as reference.
    management: state.reference === null ? 'AUTONOMOUS' : 'BILLING',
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
  const primary = view.primaryProduct;
  return {
    entitlements: view.entitlements,
    primaryProduct: primary
      ? {
          key: primary.product.key,
          name: primary.product.toState().name,
          revision: primary.revision.number,
          origin: primary.origin,
        }
      : null,
  };
}

function toSubscriptionDiscountResponse(discount: SubscriptionDiscount | null) {
  return discount ? { ...discount, endsAt: discount.endsAt?.toISOString() ?? null } : null;
}

export function toCommerceResponse(view: AdminCommerceView): CommerceResponse {
  return {
    ...toEntitlementsResponse(view),
    subscriptions: view.subscriptions.map((subscription) =>
      Object.assign(toSubscriptionResponse(subscription), {
        mrr: subscription.mrr,
        provider: subscription.provider,
        discount: toSubscriptionDiscountResponse(subscription.discount),
      }),
    ),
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
    [ProductNotFoundError, 404, CATALOG_ERROR_CODES.productNotFound],
    [ProductKeyTakenError, 409, CATALOG_ERROR_CODES.productKeyTaken],
    [ProductInUseError, 409, CATALOG_ERROR_CODES.productInUse],
    [RevisionNotFoundError, 404, CATALOG_ERROR_CODES.revisionNotFound],
    [PriceNotFoundError, 404, CATALOG_ERROR_CODES.priceNotFound],
    [SubscriptionNotFoundError, 404, CATALOG_ERROR_CODES.subscriptionNotFound],
    [SubscriptionEndedError, 409, CATALOG_ERROR_CODES.subscriptionEnded],
    [SubscriptionBillingManagedError, 409, CATALOG_ERROR_CODES.subscriptionBillingManaged],
    [PurchaseNotFoundError, 404, CATALOG_ERROR_CODES.purchaseNotFound],
    [GroupAlreadyActiveError, 409, CATALOG_ERROR_CODES.groupAlreadyActive],
    [ProductGroupNotFoundError, 404, CATALOG_ERROR_CODES.groupNotFound],
    [ProductGroupKeyTakenError, 409, CATALOG_ERROR_CODES.groupKeyTaken],
    [ProductGroupInUseError, 409, CATALOG_ERROR_CODES.groupInUse],
    [MarketNotFoundError, 404, CATALOG_ERROR_CODES.marketNotFound],
    [MarketKeyTakenError, 409, CATALOG_ERROR_CODES.marketKeyTaken],
    [PriceCadenceTakenError, 409, CATALOG_ERROR_CODES.priceCadenceTaken],
    [TranslationNotFoundError, 404, CATALOG_ERROR_CODES.translationNotFound],
    [CatalogInvalidError, 400, CATALOG_ERROR_CODES.invalidRequest],
  ];
  if (error instanceof SalesExportTooLargeError) {
    return new HttpError(422, CATALOG_ERROR_CODES.salesExportTooLarge, error.message, {
      details: { max: error.max },
    });
  }
  if (error instanceof PermissionDeniedError) {
    return new HttpError(403, CATALOG_ERROR_CODES.forbidden, error.message, {
      details: { permission: error.permission },
    });
  }
  const match = statuses.find(([type]) => error instanceof type);
  return match && error instanceof Error ? new HttpError(match[1], match[2], error.message) : error;
}

// Why it was canceled (#533); null when nothing was said.
function cancellationOf(state: SubscriptionState) {
  return state.cancellationReason || state.cancellationComment
    ? { reason: state.cancellationReason, comment: state.cancellationComment }
    : null;
}
