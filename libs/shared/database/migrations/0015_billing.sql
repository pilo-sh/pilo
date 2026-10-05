CREATE TABLE "billing_customers" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"provider_configuration_id" text NOT NULL,
	"external_customer_id" text NOT NULL,
	"email" text,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "billing_customers_organization_configuration_unique" UNIQUE("organization_id","provider_configuration_id"),
	CONSTRAINT "billing_customers_external_unique" UNIQUE("provider_configuration_id","external_customer_id")
);
--> statement-breakpoint
ALTER TABLE "billing_customers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "billing_price_mappings" (
	"catalog_price_id" text NOT NULL,
	"provider_configuration_id" text NOT NULL,
	"external_price_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "billing_price_mappings_pk" PRIMARY KEY("catalog_price_id","provider_configuration_id")
);
--> statement-breakpoint
CREATE TABLE "billing_provider_configurations" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"provider" text NOT NULL,
	"external_account_id" text NOT NULL,
	"api_secret" text NOT NULL,
	"webhook_secret" text NOT NULL,
	"active" boolean NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"deactivated_at" timestamp with time zone,
	CONSTRAINT "billing_provider_configurations_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "billing_settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"success_url_template" text,
	"cancel_url_template" text,
	"portal_return_url_template" text,
	"grace_period_days" integer NOT NULL,
	"on_grace_expired" text NOT NULL,
	"refund_policy" text NOT NULL,
	"cancellation_timing" text NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "billing_settings_single_row_check" CHECK ("billing_settings"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "billing_webhook_events" (
	"id" text PRIMARY KEY NOT NULL,
	"provider_configuration_id" text NOT NULL,
	"external_event_id" text NOT NULL,
	"type" text NOT NULL,
	"external_object_id" text,
	"status" text NOT NULL,
	"attempts" integer NOT NULL,
	"last_error" text,
	"received_at" timestamp with time zone NOT NULL,
	"processed_at" timestamp with time zone,
	CONSTRAINT "billing_webhook_events_external_unique" UNIQUE("provider_configuration_id","external_event_id")
);
--> statement-breakpoint
ALTER TABLE "billing_customers" ADD CONSTRAINT "billing_customers_provider_configuration_id_billing_provider_configurations_id_fk" FOREIGN KEY ("provider_configuration_id") REFERENCES "public"."billing_provider_configurations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_price_mappings" ADD CONSTRAINT "billing_price_mappings_provider_configuration_id_billing_provider_configurations_id_fk" FOREIGN KEY ("provider_configuration_id") REFERENCES "public"."billing_provider_configurations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_webhook_events" ADD CONSTRAINT "billing_webhook_events_provider_configuration_id_billing_provider_configurations_id_fk" FOREIGN KEY ("provider_configuration_id") REFERENCES "public"."billing_provider_configurations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "billing_provider_configurations_one_active" ON "billing_provider_configurations" USING btree ("active") WHERE "billing_provider_configurations"."active";--> statement-breakpoint
CREATE INDEX "billing_webhook_events_status_received_idx" ON "billing_webhook_events" USING btree ("status","received_at");--> statement-breakpoint
CREATE POLICY "billing_customers_tenant_isolation" ON "billing_customers" AS PERMISSIVE FOR ALL TO public USING ("organization_id" = current_setting('app.organization_id', true));--> statement-breakpoint
ALTER TABLE "billing_customers" FORCE ROW LEVEL SECURITY;