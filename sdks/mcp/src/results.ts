// Trimmed results: what an assistant needs to answer, not every field of the admin API. Nothing
// here may carry a secret: the admin API returns none on these routes but one (a new webhook
// endpoint's signing secret), which is dropped by name.
import { MAX_TEXT_LENGTH } from './tools.constants.js';
import type {
  Product,
  CatalogPrice,
  Organizations,
  Accounts,
  Subscriptions,
  Purchases,
  Analytics,
  Endpoint,
  CreatedEndpoint,
  Deliveries,
  Delivery,
  ApiKey,
} from './results.types.js';
import type { Page } from './tools.types.js';

export function shortText(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return value.length > MAX_TEXT_LENGTH ? `${value.slice(0, MAX_TEXT_LENGTH)}…` : value;
}

export function page<Item, Out>(
  answer: { items: Item[]; pageInfo: { nextCursor: string | null } },
  map: (item: Item) => Out,
): Page<Out> {
  return { items: answer.items.map(map), nextCursor: answer.pageInfo.nextCursor };
}

export function price(value: CatalogPrice) {
  return {
    id: value.id,
    type: value.type,
    amount: value.amount,
    currency: value.currency,
    interval: value.interval,
    intervalCount: value.intervalCount,
    trialDays: value.trialDays,
    market: value.market,
    active: value.active,
  };
}

/** A product of a list: its prices and the rights of its current revision. */
export function productSummary(value: Product) {
  const current = value.revisions.find((revision) => revision.number === value.currentRevision);
  return {
    id: value.id,
    key: value.key,
    name: value.name,
    kind: value.kind,
    group: value.group,
    active: value.active,
    visibility: value.visibility,
    currentRevision: value.currentRevision,
    entitlements: current?.entitlements ?? [],
    prices: value.prices.map(price),
  };
}

/** A product read alone: every revision too, without its translations' long texts. */
export function productDetail(value: Product) {
  return {
    ...productSummary(value),
    metadata: value.metadata,
    revisions: value.revisions.map((revision) => ({
      number: revision.number,
      entitlements: revision.entitlements,
      allocations: revision.allocations,
      locales: revision.translations.map((translation) => translation.locale),
      createdAt: revision.createdAt,
    })),
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
}

export function organization(value: Organizations['items'][number]) {
  return {
    id: value.id,
    kind: value.kind,
    name: value.name,
    owner: value.owner,
    memberCount: value.memberCount,
    commerce: value.commerce,
    createdAt: value.createdAt,
  };
}

export function account(value: Accounts['items'][number]) {
  return {
    id: value.id,
    email: value.email,
    emailVerified: value.emailVerified,
    firstName: value.firstName,
    access: value.access,
    twoFactor: value.twoFactor,
    suspendedAt: value.suspendedAt,
    lastSignedInAt: value.lastSignedInAt,
    signInMethods: value.signInMethods,
    createdAt: value.createdAt,
  };
}

export function subscription(value: Subscriptions['items'][number]) {
  return {
    id: value.id,
    status: value.status,
    product: value.product,
    priceId: value.price.id,
    amount: value.price.amount,
    currency: value.price.currency,
    interval: value.price.interval,
    quantity: value.quantity,
    management: value.management,
    organization: value.organization,
    startedAt: value.startedAt,
    currentPeriod: value.currentPeriod,
    renewsAt: value.renewsAt,
    trialEndsAt: value.trialEndsAt,
    canceledAt: value.canceledAt,
    endsAt: value.endsAt,
    pendingChange: value.pendingChange,
  };
}

export function purchase(value: Purchases['items'][number]) {
  return {
    id: value.id,
    status: value.status,
    product: value.product,
    priceId: value.price.id,
    amount: value.price.amount,
    currency: value.price.currency,
    quantity: value.quantity,
    management: value.management,
    organization: value.organization,
    purchasedAt: value.purchasedAt,
    refundedAt: value.refundedAt,
  };
}

/** The metrics without the daily series. */
export function revenueSummary(value: Analytics) {
  const { series: _series, ...metrics } = value;
  return metrics;
}

export function endpoint(value: Endpoint) {
  return {
    id: value.id,
    url: value.url,
    description: shortText(value.description),
    eventTypes: value.eventTypes,
    enabled: value.enabled,
    disabledReason: value.disabledReason,
    failingSince: value.failingSince,
    createdAt: value.createdAt,
  };
}

/** A new endpoint, without its signing secret: the assistant never holds it. */
export function createdEndpoint(value: CreatedEndpoint) {
  const { secret: _secret, ...rest } = value;
  return endpoint(rest);
}

export function delivery(value: Deliveries['items'][number]) {
  return {
    id: value.id,
    eventId: value.eventId,
    eventType: value.eventType,
    status: value.status,
    attempts: value.attempts,
    lastAttempt: value.lastAttempt,
    lastAttemptAt: value.lastAttemptAt,
    nextAttemptAt: value.nextAttemptAt,
    createdAt: value.createdAt,
  };
}

export function deliveryDetail(value: Delivery) {
  return {
    ...delivery(value),
    endpointId: value.endpointId,
    occurredAt: value.occurredAt,
    payload: value.payload,
    attemptLog: value.attemptLog,
  };
}

/** A key's metadata: it has no readable secret, and nothing else is sensitive here. */
export function apiKey(value: ApiKey) {
  return {
    id: value.id,
    name: value.name,
    prefix: value.prefix,
    scopes: value.scopes,
    createdAt: value.createdAt,
    expiresAt: value.expiresAt,
    lastUsedAt: value.lastUsedAt,
    revokedAt: value.revokedAt,
  };
}
