import { OVERVIEW_ACTIONS, READY_WHEN } from '~/console.constants';
import type {
  AttentionItem,
  OverviewCount,
  OverviewSources,
  ReadyStep,
  SetupItem,
} from '~/console.types';

const set = (value: string | null | undefined) => typeof value === 'string' && value.length > 0;

// An API key still accepted: neither revoked nor expired.
function activeKey(key: { revokedAt: string | null; expiresAt: string | null }, now: Date) {
  return key.revokedAt === null && (key.expiresAt === null || new Date(key.expiresAt) > now);
}

// How many of a list are active.
const active = (list: { active: boolean }[]) => list.filter((one) => one.active).length;

// A new instance's five steps, in order; a step whose source the admin cannot read is left out.
export function readySteps(sources: OverviewSources, now = new Date()): ReadyStep[] {
  const steps: (ReadyStep | undefined)[] = [
    sources.email && {
      id: 'emails',
      done: sources.email.configured,
      optional: false,
      action: OVERVIEW_ACTIONS.emails,
    },
    sources.identity && {
      id: 'signIn',
      done: set(sources.identity.passwordResetUrlTemplate),
      optional: false,
      action: OVERVIEW_ACTIONS.signIn,
    },
    sources.offers && {
      id: 'offer',
      done: sources.offers.length > 0,
      optional: false,
      action: OVERVIEW_ACTIONS.offer,
    },
    sources.provider && {
      id: 'payments',
      done: sources.provider.configured,
      optional: true,
      action: OVERVIEW_ACTIONS.payments,
    },
    sources.apiKeys && {
      id: 'apiKey',
      done: sources.apiKeys.some((key) => activeKey(key, now)),
      optional: false,
      action: OVERVIEW_ACTIONS.apiKey,
    },
  ];
  return steps.filter((step): step is ReadyStep => step !== undefined);
}

// A new instance until the product is wired and can sell (READY_WHEN): what is left of the rest,
// emails or the reset page, then shows as needing attention.
export function instanceReady(steps: ReadyStep[]): boolean {
  return steps.every((step) => step.done || !READY_WHEN.includes(step.id));
}

// What fails first (red), then what stays to configure (amber).
export function attentionItems(sources: OverviewSources): AttentionItem[] {
  const items: AttentionItem[] = [];
  const failed = sources.failedWebhooks?.length ?? 0;
  if (failed > 0) {
    items.push({
      id: 'webhooks',
      tone: 'failing',
      count: failed,
      action: OVERVIEW_ACTIONS.webhooks,
    });
  }
  if (sources.email && !sources.email.configured) {
    items.push({ id: 'emails', tone: 'configure', action: OVERVIEW_ACTIONS.emails });
  }
  if (sources.identity && !set(sources.identity.passwordResetUrlTemplate)) {
    items.push({ id: 'passwordReset', tone: 'configure', action: OVERVIEW_ACTIONS.signIn });
  }
  return items;
}

// A running instance's setup, each item where the console sets it; unreadable ones are left out.
export function setupItems(sources: OverviewSources): SetupItem[] {
  const { email, identity, provider, billing, organizations, projects, offers } = sources;
  const items: (SetupItem | undefined)[] = [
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
  ];
  return items.filter((item): item is SetupItem => item !== undefined);
}

// The catalog's figures and the keys still accepted; unreadable ones are left out.
export function overviewCounts(sources: OverviewSources, now = new Date()): OverviewCount[] {
  const { offers, groups, markets, meters, apiKeys } = sources;
  const counts: (OverviewCount | undefined)[] = [
    offers && { id: 'offers', total: offers.length, active: active(offers) },
    groups && { id: 'groups', total: groups.length },
    markets && { id: 'markets', total: markets.length, active: active(markets) },
    meters && { id: 'meters', total: meters.length, active: active(meters) },
    apiKeys && { id: 'apiKeys', total: apiKeys.filter((key) => activeKey(key, now)).length },
  ];
  return counts.filter((count): count is OverviewCount => count !== undefined);
}
