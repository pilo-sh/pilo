import type { OperatorEvent } from './account.types';

// The API's rule for a new password (PUT /v1/admin/session/password): checked before sending.
export const PASSWORD_MIN_LENGTH = 12;

// The signed-in admin's own sales emails: a console session only, any role (#544).
export const NOTIFICATIONS_PATH = '/v1/admin/me/notifications';
export const NOTIFICATIONS_KEY = ['account', 'notifications'] as const;

// The events an admin can be emailed about, in the page's order; the message keys drop the dot.
export const OPERATOR_EVENTS: readonly OperatorEvent[] = [
  'subscription.started',
  'subscription.renewed',
  'subscription.canceled',
  'subscription.past_due',
  'purchase.completed',
  'purchase.refunded',
];
