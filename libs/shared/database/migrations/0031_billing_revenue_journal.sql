CREATE TABLE "billing_revenue_entries" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"provider_configuration_id" text NOT NULL,
	"kind" text NOT NULL,
	"billing_subscription_id" text,
	"billing_purchase_id" text,
	"currency" text NOT NULL,
	"collected" integer NOT NULL,
	"mrr_change" integer NOT NULL,
	"external_invoice_id" text,
	"deduplication_key" text NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	CONSTRAINT "billing_revenue_entries_key_unique" UNIQUE("deduplication_key")
);
--> statement-breakpoint
ALTER TABLE "billing_revenue_entries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_revenue_entries" ADD CONSTRAINT "billing_revenue_entries_provider_configuration_id_billing_provider_configurations_id_fk" FOREIGN KEY ("provider_configuration_id") REFERENCES "public"."billing_provider_configurations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_revenue_entries" ADD CONSTRAINT "billing_revenue_entries_billing_subscription_id_billing_subscriptions_id_fk" FOREIGN KEY ("billing_subscription_id") REFERENCES "public"."billing_subscriptions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_revenue_entries" ADD CONSTRAINT "billing_revenue_entries_billing_purchase_id_billing_purchases_id_fk" FOREIGN KEY ("billing_purchase_id") REFERENCES "public"."billing_purchases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "billing_revenue_entries_occurred_idx" ON "billing_revenue_entries" USING btree ("occurred_at");--> statement-breakpoint
CREATE POLICY "billing_revenue_entries_tenant_isolation" ON "billing_revenue_entries" AS PERMISSIVE FOR ALL TO public USING ("organization_id" = current_setting('app.organization_id', true) or current_setting('app.cross_tenant', true) = 'on');