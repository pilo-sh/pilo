ALTER TABLE "billing_checkouts" RENAME COLUMN "offer_revision_id" TO "product_revision_id";
--> statement-breakpoint
ALTER TABLE "billing_checkouts" RENAME COLUMN "offer_name" TO "product_name";
--> statement-breakpoint
ALTER TABLE "catalog_offer_groups" RENAME TO "catalog_product_groups";
--> statement-breakpoint
ALTER TABLE "catalog_product_groups" RENAME COLUMN "default_offer_id" TO "default_product_id";
--> statement-breakpoint
ALTER TABLE "catalog_product_groups" RENAME CONSTRAINT "catalog_offer_groups_key_unique" TO "catalog_product_groups_key_unique";
--> statement-breakpoint
ALTER TABLE "catalog_product_groups" RENAME CONSTRAINT "catalog_offer_groups_selection_check" TO "catalog_product_groups_selection_check";
--> statement-breakpoint
ALTER TABLE "catalog_offer_revisions" RENAME TO "catalog_product_revisions";
--> statement-breakpoint
ALTER TABLE "catalog_product_revisions" RENAME COLUMN "offer_id" TO "product_id";
--> statement-breakpoint
ALTER TABLE "catalog_product_revisions" RENAME CONSTRAINT "catalog_offer_revisions_offer_fk" TO "catalog_product_revisions_product_fk";
--> statement-breakpoint
ALTER TABLE "catalog_product_revisions" RENAME CONSTRAINT "catalog_offer_revisions_offer_number_unique" TO "catalog_product_revisions_product_number_unique";
--> statement-breakpoint
ALTER TABLE "catalog_offer_translations" RENAME TO "catalog_product_translations";
--> statement-breakpoint
ALTER TABLE "catalog_product_translations" RENAME CONSTRAINT "catalog_offer_translations_revision_fk" TO "catalog_product_translations_revision_fk";
--> statement-breakpoint
ALTER TABLE "catalog_product_translations" RENAME CONSTRAINT "catalog_offer_translations_pk" TO "catalog_product_translations_pk";
--> statement-breakpoint
ALTER TABLE "catalog_offers" RENAME TO "catalog_products";
--> statement-breakpoint
ALTER TABLE "catalog_products" RENAME CONSTRAINT "catalog_offers_group_fk" TO "catalog_products_group_fk";
--> statement-breakpoint
ALTER TABLE "catalog_products" RENAME CONSTRAINT "catalog_offers_key_unique" TO "catalog_products_key_unique";
--> statement-breakpoint
ALTER TABLE "catalog_products" RENAME CONSTRAINT "catalog_offers_kind_check" TO "catalog_products_kind_check";
--> statement-breakpoint
ALTER TABLE "catalog_prices" RENAME COLUMN "offer_id" TO "product_id";
--> statement-breakpoint
ALTER TABLE "catalog_prices" RENAME CONSTRAINT "catalog_prices_offer_fk" TO "catalog_prices_product_fk";
--> statement-breakpoint
ALTER TABLE "purchases" RENAME COLUMN "offer_id" TO "product_id";
--> statement-breakpoint
ALTER TABLE "purchases" RENAME CONSTRAINT "purchases_offer_fk" TO "purchases_product_fk";
--> statement-breakpoint
ALTER TABLE "subscriptions" RENAME COLUMN "offer_id" TO "product_id";
--> statement-breakpoint
ALTER TABLE "subscriptions" RENAME CONSTRAINT "subscriptions_offer_fk" TO "subscriptions_product_fk";
