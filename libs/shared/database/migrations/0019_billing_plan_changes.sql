ALTER TABLE "billing_subscriptions" ADD COLUMN "catalog_price_id" text;--> statement-breakpoint
ALTER TABLE "billing_subscriptions" ADD COLUMN "quantity" integer;--> statement-breakpoint
ALTER TABLE "billing_subscriptions" ADD COLUMN "pending_change" jsonb;--> statement-breakpoint
-- Subscriptions started before D4 bill the plan their checkout sold.
UPDATE "billing_subscriptions" SET "catalog_price_id" = "billing_checkouts"."catalog_price_id", "quantity" = "billing_checkouts"."quantity" FROM "billing_checkouts" WHERE "billing_checkouts"."id" = "billing_subscriptions"."checkout_id" AND "billing_subscriptions"."catalog_price_id" IS NULL;