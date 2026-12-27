-- Why a subscription was canceled (#533), on catalog and billing subscriptions. Additive and
-- nullable: the previous release neither reads nor writes them.
ALTER TABLE "billing_subscriptions" ADD COLUMN "cancellation_reason" text;--> statement-breakpoint
ALTER TABLE "billing_subscriptions" ADD COLUMN "cancellation_comment" text;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "cancellation_reason" text;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "cancellation_comment" text;