// GET/PUT /v1/admin/me/notifications (#544): the sales emails the signed-in admin gets. The keys
// are the webhook events' names.
export type OperatorEvent =
  | 'subscription.started'
  | 'subscription.renewed'
  | 'subscription.canceled'
  | 'subscription.past_due'
  | 'purchase.completed'
  | 'purchase.refunded';

export interface OperatorNotifications {
  events: Readonly<Record<OperatorEvent, boolean>>;
}
