ALTER TABLE "catalog_prices" ADD COLUMN "metadata" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "catalog_products" ADD COLUMN "metadata" jsonb DEFAULT '{}'::jsonb NOT NULL;