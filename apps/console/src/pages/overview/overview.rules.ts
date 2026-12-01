import { routePath } from '@/app/routes';
import { OVERVIEW_ACTIONS, READY_WHEN, WEBHOOK_EVENTS_PAGE } from './overview.constants';
import type {
  ApiKey,
  AttentionItem,
  Figure,
  OverviewAction,
  OverviewSources,
  ReadyStep,
  SetupItem,
} from './overview.types';

// The overview's rules: which steps, items and figures the sources give. A block whose source the
// admin cannot read is left out, never guessed.

function set(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.length > 0;
}

// An API key still accepted: neither revoked nor expired.
export function activeKey(key: ApiKey, now: Date): boolean {
  return key.revokedAt === null && (key.expiresAt === null || new Date(key.expiresAt) > now);
}

function active(list: { active: boolean }[]): number {
  return list.filter((one) => one.active).length;
}

function defined<T>(list: (T | undefined | false)[]): T[] {
  return list.filter((one): one is T => one !== undefined && one !== false);
}

// A new instance's five steps, in order.
export function readySteps(sources: OverviewSources, now = new Date()): ReadyStep[] {
  const { email, identity, offers, provider, apiKeys } = sources;
  return defined<ReadyStep>([
    email && {
      id: 'emails',
      done: email.configured,
      optional: false,
      action: OVERVIEW_ACTIONS.emails,
    },
    identity && {
      id: 'signIn',
      done: set(identity.passwordResetUrlTemplate),
      optional: false,
      action: OVERVIEW_ACTIONS.signIn,
    },
    offers && {
      id: 'offer',
      done: offers.length > 0,
      optional: false,
      action: OVERVIEW_ACTIONS.offer,
    },
    provider && {
      id: 'payments',
      done: provider.configured,
      optional: true,
      action: OVERVIEW_ACTIONS.payments,
    },
    apiKeys && {
      id: 'apiKey',
      done: apiKeys.some((key) => activeKey(key, now)),
      optional: false,
      action: OVERVIEW_ACTIONS.apiKey,
    },
  ]);
}

// Ready once the product is wired and can sell (READY_WHEN).
export function instanceReady(steps: ReadyStep[]): boolean {
  return steps.every((step) => step.done || !READY_WHEN.includes(step.id));
}

// What fails first (red), then what stays to configure (amber).
export function attentionItems(sources: OverviewSources): AttentionItem[] {
  const { failedWebhooks, subscriptions, email, identity } = sources;
  return defined<AttentionItem>([
    failedWebhooks !== undefined &&
      failedWebhooks.length > 0 && {
        id: 'webhooks',
        tone: 'danger',
        count: failedWebhooks.length,
        action: OVERVIEW_ACTIONS.webhooks,
      },
    subscriptions !== undefined &&
      subscriptions.past_due > 0 && {
        id: 'pastDue',
        tone: 'danger',
        count: subscriptions.past_due,
        action: OVERVIEW_ACTIONS.pastDue,
      },
    email !== undefined &&
      !email.configured && { id: 'emails', tone: 'warning', action: OVERVIEW_ACTIONS.emails },
    identity !== undefined &&
      !set(identity.passwordResetUrlTemplate) && {
        id: 'passwordReset',
        tone: 'warning',
        action: OVERVIEW_ACTIONS.signIn,
      },
  ]);
}

// A running instance's setup, each item where the console sets it.
export function setupItems(sources: OverviewSources): SetupItem[] {
  const { email, identity, provider, billing, organizations, projects, offers } = sources;
  return defined<SetupItem>([
    email && { id: 'emails', done: email.configured, place: 'emails' },
    identity && {
      id: 'passwordReset',
      done: set(identity.passwordResetUrlTemplate),
      place: 'signIn',
    },
    provider && { id: 'payments', done: provider.configured, place: 'payments' },
    billing && {
      id: 'checkoutPages',
      done: set(billing.successUrlTemplate) && set(billing.cancelUrlTemplate),
      place: 'payments',
    },
    billing && { id: 'portalPage', done: set(billing.portalReturnUrlTemplate), place: 'payments' },
    organizations && {
      id: 'organizationInvitation',
      done: set(organizations.invitationUrlTemplate),
      place: 'organizations',
    },
    projects && {
      id: 'projectInvitation',
      done: set(projects.invitationUrlTemplate),
      place: 'organizations',
    },
    offers && { id: 'firstOffer', done: offers.length > 0, place: 'offers' },
  ]);
}

// The sales figures the API counts, then the catalog's and the keys still accepted. Counts only:
// the API serves no revenue figure yet.
export function salesFigures(sources: OverviewSources): Figure[] {
  const { subscriptions, purchases } = sources;
  return defined<Figure>([
    subscriptions && {
      id: 'subscriptions',
      value: subscriptions.active,
      caption: { key: 'figures.subscriptionsCaption', count: subscriptions.ending },
      route: 'salesSubscriptions',
    },
    subscriptions && {
      id: 'pastDue',
      value: subscriptions.past_due,
      caption: { key: 'figures.pastDueCaption' },
      route: 'salesSubscriptions',
    },
    subscriptions && {
      id: 'ended',
      value: subscriptions.endedRecently,
      caption: { key: 'figures.endedCaption', count: subscriptions.ended },
      route: 'salesSubscriptions',
    },
    purchases && {
      id: 'purchases',
      value: purchases.purchasedRecently,
      caption: {
        key: 'figures.purchasesCaption',
        count: purchases.completed,
        params: { refunded: purchases.refunded },
      },
      route: 'salesPurchases',
    },
  ]);
}

export function catalogFigures(sources: OverviewSources, now = new Date()): Figure[] {
  const { offers, groups, markets, meters, apiKeys } = sources;
  return defined<Figure>([
    offers && {
      id: 'offers',
      value: offers.length,
      caption: { key: 'counts.active', params: { count: active(offers) } },
      route: 'offers',
    },
    groups && { id: 'groups', value: groups.length, route: 'groups' },
    markets && {
      id: 'markets',
      value: markets.length,
      caption: { key: 'counts.active', params: { count: active(markets) } },
      route: 'markets',
    },
    meters && {
      id: 'meters',
      value: meters.length,
      caption: { key: 'counts.active', params: { count: active(meters) } },
      route: 'meters',
    },
    apiKeys && {
      id: 'apiKeys',
      value: apiKeys.filter((key) => activeKey(key, now)).length,
      caption: { key: 'figures.apiKeysCaption' },
      route: 'apiKeys',
    },
  ]);
}

// Where an action's button leads; none for a write the admin's role does not allow.
export function actionHref(action: OverviewAction, canWrite: boolean): string | undefined {
  return action.write && !canWrite ? undefined : routePath(action.route);
}

// An attention item's count as shown: the webhook inbox answers one page, and a full page may hide
// more failures.
export function shownCount(item: AttentionItem): string | number {
  const count = item.count ?? 1;
  return item.id === 'webhooks' && count >= WEBHOOK_EVENTS_PAGE ? `${WEBHOOK_EVENTS_PAGE}+` : count;
}
