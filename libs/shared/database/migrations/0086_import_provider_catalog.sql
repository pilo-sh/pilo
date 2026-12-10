-- Importing what the payment provider already sells into the catalog (#437, ADR-023 § 6).
-- Additive: the previous release ignores the table.
-- - billing_imported_products: the catalog product a provider product was imported into, per
--   configuration, so that a later import adds its prices to the same catalog product.
CREATE TABLE "billing_imported_products" (
	"provider_configuration_id" text NOT NULL,
	"external_product_id" text NOT NULL,
	"application_id" text DEFAULT current_application_id() NOT NULL,
	"catalog_product_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "billing_imported_products_pk" PRIMARY KEY("provider_configuration_id","external_product_id")
);
--> statement-breakpoint
ALTER TABLE "billing_imported_products" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_imported_products" ADD CONSTRAINT "billing_imported_products_provider_configuration_id_billing_provider_configurations_id_fk" FOREIGN KEY ("provider_configuration_id") REFERENCES "public"."billing_provider_configurations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "billing_imported_products_application" ON "billing_imported_products" AS PERMISSIVE FOR ALL TO public USING ("billing_imported_products"."application_id" = current_application_id()) WITH CHECK ("billing_imported_products"."application_id" = current_application_id());--> statement-breakpoint
-- Application-owned tables force row level security, like their sibling billing tables (#324).
ALTER TABLE "billing_imported_products" FORCE ROW LEVEL SECURITY;
