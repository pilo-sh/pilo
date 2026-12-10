-- Publishing the catalog to the payment provider, and tax handling (#437, ADR-023). Additive:
-- the previous release ignores the three tables and the new columns, whose defaults keep every
-- existing row as it behaves today (no tax handling, prices linked by hand, no tax recorded).
-- - billing_provider_products: the provider products Pilo created for catalog products;
-- - billing_retired_price_mappings: the provider prices a replaced mapping pointed to, so that
--   subscriptions still billed with one keep resolving to their catalog price;
-- - billing_product_tax_codes: the application's default product tax code and each product's own.
CREATE TABLE "billing_product_tax_codes" (
	"id" text PRIMARY KEY NOT NULL,
	"application_id" text DEFAULT current_application_id() NOT NULL,
	"provider" text NOT NULL,
	"catalog_product_id" text,
	"tax_code" text NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "billing_product_tax_codes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "billing_provider_products" (
	"catalog_product_id" text NOT NULL,
	"application_id" text DEFAULT current_application_id() NOT NULL,
	"provider_configuration_id" text NOT NULL,
	"external_product_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "billing_provider_products_pk" PRIMARY KEY("catalog_product_id","provider_configuration_id")
);
--> statement-breakpoint
ALTER TABLE "billing_provider_products" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "billing_retired_price_mappings" (
	"application_id" text DEFAULT current_application_id() NOT NULL,
	"provider_configuration_id" text NOT NULL,
	"external_price_id" text NOT NULL,
	"catalog_price_id" text NOT NULL,
	"origin" text NOT NULL,
	"retired_at" timestamp with time zone NOT NULL,
	CONSTRAINT "billing_retired_price_mappings_pk" PRIMARY KEY("provider_configuration_id","external_price_id","catalog_price_id")
);
--> statement-breakpoint
ALTER TABLE "billing_retired_price_mappings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_checkouts" ADD COLUMN "tax_handling" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "billing_checkouts" ADD COLUMN "price_tax_behavior" text;--> statement-breakpoint
ALTER TABLE "billing_checkouts" ADD COLUMN "tax_amount" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "billing_price_mappings" ADD COLUMN "origin" text DEFAULT 'MANUAL' NOT NULL;--> statement-breakpoint
ALTER TABLE "billing_price_mappings" ADD COLUMN "tax_behavior" text;--> statement-breakpoint
ALTER TABLE "billing_provider_configurations" ADD COLUMN "tax_handling" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "billing_provider_configurations" ADD COLUMN "price_tax_behavior" text;--> statement-breakpoint
ALTER TABLE "billing_revenue_entries" ADD COLUMN "tax" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "billing_provider_products" ADD CONSTRAINT "billing_provider_products_provider_configuration_id_billing_provider_configurations_id_fk" FOREIGN KEY ("provider_configuration_id") REFERENCES "public"."billing_provider_configurations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_retired_price_mappings" ADD CONSTRAINT "billing_retired_price_mappings_provider_configuration_id_billing_provider_configurations_id_fk" FOREIGN KEY ("provider_configuration_id") REFERENCES "public"."billing_provider_configurations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "billing_product_tax_codes_default_unique" ON "billing_product_tax_codes" USING btree ("application_id","provider") WHERE "billing_product_tax_codes"."catalog_product_id" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "billing_product_tax_codes_product_unique" ON "billing_product_tax_codes" USING btree ("application_id","provider","catalog_product_id") WHERE "billing_product_tax_codes"."catalog_product_id" is not null;--> statement-breakpoint
ALTER TABLE "billing_provider_configurations" ADD CONSTRAINT "billing_provider_configurations_tax_check" CHECK (("billing_provider_configurations"."tax_handling" = 'none') = ("billing_provider_configurations"."price_tax_behavior" is null));--> statement-breakpoint
CREATE POLICY "billing_product_tax_codes_application" ON "billing_product_tax_codes" AS PERMISSIVE FOR ALL TO public USING ("billing_product_tax_codes"."application_id" = current_application_id()) WITH CHECK ("billing_product_tax_codes"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "billing_provider_products_application" ON "billing_provider_products" AS PERMISSIVE FOR ALL TO public USING ("billing_provider_products"."application_id" = current_application_id()) WITH CHECK ("billing_provider_products"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "billing_retired_price_mappings_application" ON "billing_retired_price_mappings" AS PERMISSIVE FOR ALL TO public USING ("billing_retired_price_mappings"."application_id" = current_application_id()) WITH CHECK ("billing_retired_price_mappings"."application_id" = current_application_id());--> statement-breakpoint
-- Application-owned tables force row level security, like their sibling billing tables (#324).
ALTER TABLE "billing_product_tax_codes" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_provider_products" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_retired_price_mappings" FORCE ROW LEVEL SECURITY;
