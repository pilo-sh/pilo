-- session.revoked (ADR-028 § 6) joins the event types the outbox accepts. Additive: the previous
-- release writes none, and its worker delivers one like any other event.
ALTER TABLE "webhook_events" DROP CONSTRAINT "webhook_events_type_check";--> statement-breakpoint
ALTER TABLE "webhook_events" ADD CONSTRAINT "webhook_events_type_check" CHECK ("webhook_events"."type" in ('subscription.started', 'subscription.renewed', 'subscription.past_due', 'subscription.canceled', 'subscription.ended', 'subscription.changed', 'purchase.completed', 'purchase.refunded', 'checkout.expired', 'member.joined', 'member.role_changed', 'member.removed', 'organization.deleted', 'session.revoked'));
