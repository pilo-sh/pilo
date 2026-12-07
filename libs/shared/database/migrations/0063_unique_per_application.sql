ALTER TABLE "billing_promotion_codes" DROP CONSTRAINT "billing_promotion_codes_code_key_unique";--> statement-breakpoint
ALTER TABLE "billing_provider_configurations" DROP CONSTRAINT "billing_provider_configurations_key_unique";--> statement-breakpoint
ALTER TABLE "catalog_allocations" DROP CONSTRAINT "catalog_allocations_idempotency_key_unique";--> statement-breakpoint
ALTER TABLE "catalog_markets" DROP CONSTRAINT "catalog_markets_key_unique";--> statement-breakpoint
ALTER TABLE "catalog_product_groups" DROP CONSTRAINT "catalog_product_groups_key_unique";--> statement-breakpoint
ALTER TABLE "catalog_products" DROP CONSTRAINT "catalog_products_key_unique";--> statement-breakpoint
ALTER TABLE "purchases" DROP CONSTRAINT "purchases_reference_unique";--> statement-breakpoint
ALTER TABLE "subscriptions" DROP CONSTRAINT "subscriptions_reference_unique";--> statement-breakpoint
ALTER TABLE "early_access_requests" DROP CONSTRAINT "early_access_requests_email_unique";--> statement-breakpoint
ALTER TABLE "early_access_requests" DROP CONSTRAINT "early_access_requests_referral_code_unique";--> statement-breakpoint
ALTER TABLE "auth_users" DROP CONSTRAINT "auth_users_email_unique";--> statement-breakpoint
ALTER TABLE "credit_reservations" DROP CONSTRAINT "credit_reservations_source_key_unique";--> statement-breakpoint
ALTER TABLE "usage_events" DROP CONSTRAINT "usage_events_source_external_id_unique";--> statement-breakpoint
DROP INDEX "billing_provider_configurations_one_active";--> statement-breakpoint
CREATE UNIQUE INDEX "billing_provider_configurations_one_active" ON "billing_provider_configurations" USING btree ("application_id","active") WHERE "billing_provider_configurations"."active";--> statement-breakpoint
ALTER TABLE "billing_promotion_codes" ADD CONSTRAINT "billing_promotion_codes_code_key_unique" UNIQUE("application_id","code_key");--> statement-breakpoint
ALTER TABLE "billing_provider_configurations" ADD CONSTRAINT "billing_provider_configurations_key_unique" UNIQUE("application_id","key");--> statement-breakpoint
ALTER TABLE "catalog_allocations" ADD CONSTRAINT "catalog_allocations_idempotency_key_unique" UNIQUE("application_id","idempotency_key");--> statement-breakpoint
ALTER TABLE "catalog_markets" ADD CONSTRAINT "catalog_markets_key_unique" UNIQUE("application_id","key");--> statement-breakpoint
ALTER TABLE "catalog_product_groups" ADD CONSTRAINT "catalog_product_groups_key_unique" UNIQUE("application_id","key");--> statement-breakpoint
ALTER TABLE "catalog_products" ADD CONSTRAINT "catalog_products_key_unique" UNIQUE("application_id","key");--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_reference_unique" UNIQUE("application_id","reference");--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_reference_unique" UNIQUE("application_id","reference");--> statement-breakpoint
ALTER TABLE "early_access_requests" ADD CONSTRAINT "early_access_requests_email_unique" UNIQUE("application_id","email");--> statement-breakpoint
ALTER TABLE "early_access_requests" ADD CONSTRAINT "early_access_requests_referral_code_unique" UNIQUE("application_id","referral_code");--> statement-breakpoint
ALTER TABLE "auth_users" ADD CONSTRAINT "auth_users_email_unique" UNIQUE("application_id","email");--> statement-breakpoint
ALTER TABLE "credit_reservations" ADD CONSTRAINT "credit_reservations_source_key_unique" UNIQUE("application_id","source_key","idempotency_key");--> statement-breakpoint
ALTER TABLE "usage_events" ADD CONSTRAINT "usage_events_source_external_id_unique" UNIQUE("application_id","source","external_id");