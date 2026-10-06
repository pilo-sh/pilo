CREATE TABLE "billing_scheduled_actions" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"billing_subscription_id" text NOT NULL,
	"type" text NOT NULL,
	"execute_at" timestamp with time zone NOT NULL,
	"status" text NOT NULL,
	"deduplication_key" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"done_at" timestamp with time zone,
	CONSTRAINT "billing_scheduled_actions_key_unique" UNIQUE("deduplication_key")
);
--> statement-breakpoint
ALTER TABLE "billing_scheduled_actions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "billing_subscriptions" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"checkout_id" text NOT NULL,
	"provider_configuration_id" text NOT NULL,
	"external_subscription_id" text NOT NULL,
	"catalog_subscription_id" text,
	"status" text NOT NULL,
	"current_period_start" timestamp with time zone NOT NULL,
	"current_period_end" timestamp with time zone NOT NULL,
	"cancel_at_period_end" boolean NOT NULL,
	"end_requested_for" text,
	"end_reason" text,
	"ended_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "billing_subscriptions_checkout_unique" UNIQUE("checkout_id"),
	CONSTRAINT "billing_subscriptions_external_unique" UNIQUE("provider_configuration_id","external_subscription_id"),
	CONSTRAINT "billing_subscriptions_catalog_unique" UNIQUE("catalog_subscription_id")
);
--> statement-breakpoint
ALTER TABLE "billing_subscriptions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_settings" ALTER COLUMN "on_grace_expired" SET DEFAULT 'DOWNGRADE_TO_DEFAULT';--> statement-breakpoint
ALTER TABLE "billing_checkouts" ADD COLUMN "mode" text DEFAULT 'payment' NOT NULL;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "management" text DEFAULT 'AUTONOMOUS' NOT NULL;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "reference" text;--> statement-breakpoint
ALTER TABLE "billing_scheduled_actions" ADD CONSTRAINT "billing_scheduled_actions_billing_subscription_id_billing_subscriptions_id_fk" FOREIGN KEY ("billing_subscription_id") REFERENCES "public"."billing_subscriptions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_subscriptions" ADD CONSTRAINT "billing_subscriptions_checkout_id_billing_checkouts_id_fk" FOREIGN KEY ("checkout_id") REFERENCES "public"."billing_checkouts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_subscriptions" ADD CONSTRAINT "billing_subscriptions_provider_configuration_id_billing_provider_configurations_id_fk" FOREIGN KEY ("provider_configuration_id") REFERENCES "public"."billing_provider_configurations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "billing_scheduled_actions_subscription_idx" ON "billing_scheduled_actions" USING btree ("billing_subscription_id");--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_reference_unique" UNIQUE("reference");--> statement-breakpoint
CREATE POLICY "billing_scheduled_actions_tenant_isolation" ON "billing_scheduled_actions" AS PERMISSIVE FOR ALL TO public USING ("organization_id" = current_setting('app.organization_id', true));--> statement-breakpoint
CREATE POLICY "billing_subscriptions_tenant_isolation" ON "billing_subscriptions" AS PERMISSIVE FOR ALL TO public USING ("organization_id" = current_setting('app.organization_id', true) or current_setting('app.cross_tenant', true) = 'on');--> statement-breakpoint
ALTER TABLE "billing_subscriptions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_scheduled_actions" FORCE ROW LEVEL SECURITY;