CREATE TABLE "billing_checkouts" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"provider_configuration_id" text NOT NULL,
	"account_id" text NOT NULL,
	"catalog_price_id" text NOT NULL,
	"offer_revision_id" text NOT NULL,
	"offer_name" text NOT NULL,
	"external_price_id" text NOT NULL,
	"amount" integer NOT NULL,
	"currency" text NOT NULL,
	"quantity" integer NOT NULL,
	"status" text NOT NULL,
	"external_session_id" text,
	"url" text,
	"external_payment_id" text,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "billing_checkouts_session_unique" UNIQUE("provider_configuration_id","external_session_id")
);
--> statement-breakpoint
ALTER TABLE "billing_checkouts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "billing_purchases" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"checkout_id" text NOT NULL,
	"provider_configuration_id" text NOT NULL,
	"external_payment_id" text NOT NULL,
	"amount" integer NOT NULL,
	"currency" text NOT NULL,
	"catalog_purchase_id" text,
	"paid_at" timestamp with time zone NOT NULL,
	CONSTRAINT "billing_purchases_checkout_unique" UNIQUE("checkout_id"),
	CONSTRAINT "billing_purchases_payment_unique" UNIQUE("provider_configuration_id","external_payment_id"),
	CONSTRAINT "billing_purchases_catalog_unique" UNIQUE("catalog_purchase_id")
);
--> statement-breakpoint
ALTER TABLE "billing_purchases" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_webhook_events" ADD COLUMN "kind" text;--> statement-breakpoint
ALTER TABLE "purchases" ADD COLUMN "reference" text;--> statement-breakpoint
ALTER TABLE "billing_checkouts" ADD CONSTRAINT "billing_checkouts_provider_configuration_id_billing_provider_configurations_id_fk" FOREIGN KEY ("provider_configuration_id") REFERENCES "public"."billing_provider_configurations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_purchases" ADD CONSTRAINT "billing_purchases_checkout_id_billing_checkouts_id_fk" FOREIGN KEY ("checkout_id") REFERENCES "public"."billing_checkouts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_purchases" ADD CONSTRAINT "billing_purchases_provider_configuration_id_billing_provider_configurations_id_fk" FOREIGN KEY ("provider_configuration_id") REFERENCES "public"."billing_provider_configurations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "billing_checkouts_organization_idx" ON "billing_checkouts" USING btree ("organization_id");--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_reference_unique" UNIQUE("reference");--> statement-breakpoint
CREATE POLICY "billing_checkouts_tenant_isolation" ON "billing_checkouts" AS PERMISSIVE FOR ALL TO public USING ("organization_id" = current_setting('app.organization_id', true) or current_setting('app.cross_tenant', true) = 'on');--> statement-breakpoint
CREATE POLICY "billing_purchases_tenant_isolation" ON "billing_purchases" AS PERMISSIVE FOR ALL TO public USING ("organization_id" = current_setting('app.organization_id', true));--> statement-breakpoint
ALTER TABLE "billing_checkouts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_purchases" FORCE ROW LEVEL SECURITY;