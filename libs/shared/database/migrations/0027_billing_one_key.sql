ALTER TABLE "billing_provider_configurations" ADD COLUMN "account_name" text;--> statement-breakpoint
ALTER TABLE "billing_provider_configurations" ADD COLUMN "livemode" boolean NOT NULL;--> statement-breakpoint
ALTER TABLE "billing_provider_configurations" ADD COLUMN "webhook_endpoint_id" text;