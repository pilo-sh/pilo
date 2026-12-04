ALTER TABLE "billing_checkouts" ADD COLUMN "trial_days" integer;--> statement-breakpoint
ALTER TABLE "billing_subscriptions" ADD COLUMN "trial_ends_at" timestamp with time zone;