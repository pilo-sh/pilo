import { describe, expect, it } from 'vitest';
import en from '../settings.messages.en.json';
import fr from '../settings.messages.fr.json';
import { eventKey, groupEventTypes } from './webhooks.rules';

// The event types as the API lists them (GET /v1/admin/webhooks/event-types, ADR-018 § 2).
const EVENT_TYPES = [
  'subscription.started',
  'subscription.renewed',
  'subscription.past_due',
  'subscription.canceled',
  'subscription.resumed',
  'subscription.ended',
  'subscription.changed',
  'purchase.completed',
  'purchase.refunded',
  'checkout.expired',
  'member.joined',
  'member.role_changed',
  'member.removed',
  'organization.deleted',
  'session.revoked',
];

describe('webhook event types', () => {
  it('groups them by family, in the order the API gives', () => {
    expect(groupEventTypes(EVENT_TYPES).map((group) => [group.id, group.types.length])).toEqual([
      ['subscription', 7],
      ['purchase', 2],
      ['checkout', 1],
      ['member', 3],
      ['organization', 1],
      ['session', 1],
    ]);
  });

  it('says what each one means, in every language', () => {
    for (const messages of [en, fr]) {
      const hints: Record<string, string> = messages.webhooks.eventHints;
      expect(EVENT_TYPES.filter((type) => !hints[eventKey(type)])).toEqual([]);
    }
  });
});
