ALTER TABLE "api_keys" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_checkout_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_coupon_mappings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_discounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_price_mappings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_promotion_codes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_provider_configurations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_redemptions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_webhook_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "catalog_markets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "catalog_prices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "catalog_product_groups" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "catalog_product_revisions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "catalog_product_translations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "catalog_products" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "catalog_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "contact_messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "contact_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "contact_topics" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app_collections" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "early_access_profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "early_access_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "early_access_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "auth_accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "auth_sessions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "auth_users" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "auth_verifications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "authentication_attempts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "identity_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "oauth_providers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "email_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "email_templates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "auto_created_organizations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "organization_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "roles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "project_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "usage_meters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "usage_pricing_versions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "usage_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "usage_source_credentials" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "usage_sources" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "webhook_deliveries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "webhook_delivery_attempts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "webhook_endpoints" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "webhook_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "webhook_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "api_keys_application" ON "api_keys" AS PERMISSIVE FOR ALL TO public USING ("api_keys"."application_id" = current_application_id()) WITH CHECK ("api_keys"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "billing_checkout_links_application" ON "billing_checkout_links" AS PERMISSIVE FOR ALL TO public USING ("billing_checkout_links"."application_id" = current_application_id()) WITH CHECK ("billing_checkout_links"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "billing_checkouts_application" ON "billing_checkouts" AS RESTRICTIVE FOR ALL TO public USING ("billing_checkouts"."application_id" = current_application_id()) WITH CHECK ("billing_checkouts"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "billing_coupon_mappings_application" ON "billing_coupon_mappings" AS PERMISSIVE FOR ALL TO public USING ("billing_coupon_mappings"."application_id" = current_application_id()) WITH CHECK ("billing_coupon_mappings"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "billing_customers_application" ON "billing_customers" AS RESTRICTIVE FOR ALL TO public USING ("billing_customers"."application_id" = current_application_id()) WITH CHECK ("billing_customers"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "billing_discounts_application" ON "billing_discounts" AS PERMISSIVE FOR ALL TO public USING ("billing_discounts"."application_id" = current_application_id()) WITH CHECK ("billing_discounts"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "billing_price_mappings_application" ON "billing_price_mappings" AS PERMISSIVE FOR ALL TO public USING ("billing_price_mappings"."application_id" = current_application_id()) WITH CHECK ("billing_price_mappings"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "billing_promotion_codes_application" ON "billing_promotion_codes" AS PERMISSIVE FOR ALL TO public USING ("billing_promotion_codes"."application_id" = current_application_id()) WITH CHECK ("billing_promotion_codes"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "billing_provider_configurations_application" ON "billing_provider_configurations" AS PERMISSIVE FOR ALL TO public USING ("billing_provider_configurations"."application_id" = current_application_id()) WITH CHECK ("billing_provider_configurations"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "billing_purchases_application" ON "billing_purchases" AS RESTRICTIVE FOR ALL TO public USING ("billing_purchases"."application_id" = current_application_id()) WITH CHECK ("billing_purchases"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "billing_redemptions_application" ON "billing_redemptions" AS PERMISSIVE FOR ALL TO public USING ("billing_redemptions"."application_id" = current_application_id()) WITH CHECK ("billing_redemptions"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "billing_revenue_entries_application" ON "billing_revenue_entries" AS RESTRICTIVE FOR ALL TO public USING ("billing_revenue_entries"."application_id" = current_application_id()) WITH CHECK ("billing_revenue_entries"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "billing_scheduled_actions_application" ON "billing_scheduled_actions" AS RESTRICTIVE FOR ALL TO public USING ("billing_scheduled_actions"."application_id" = current_application_id()) WITH CHECK ("billing_scheduled_actions"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "billing_settings_application" ON "billing_settings" AS PERMISSIVE FOR ALL TO public USING ("billing_settings"."application_id" = current_application_id()) WITH CHECK ("billing_settings"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "billing_subscriptions_application" ON "billing_subscriptions" AS RESTRICTIVE FOR ALL TO public USING ("billing_subscriptions"."application_id" = current_application_id()) WITH CHECK ("billing_subscriptions"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "billing_webhook_events_application" ON "billing_webhook_events" AS PERMISSIVE FOR ALL TO public USING ("billing_webhook_events"."application_id" = current_application_id()) WITH CHECK ("billing_webhook_events"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "catalog_allocations_application" ON "catalog_allocations" AS RESTRICTIVE FOR ALL TO public USING ("catalog_allocations"."application_id" = current_application_id()) WITH CHECK ("catalog_allocations"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "catalog_markets_application" ON "catalog_markets" AS PERMISSIVE FOR ALL TO public USING ("catalog_markets"."application_id" = current_application_id()) WITH CHECK ("catalog_markets"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "catalog_prices_application" ON "catalog_prices" AS PERMISSIVE FOR ALL TO public USING ("catalog_prices"."application_id" = current_application_id()) WITH CHECK ("catalog_prices"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "catalog_product_groups_application" ON "catalog_product_groups" AS PERMISSIVE FOR ALL TO public USING ("catalog_product_groups"."application_id" = current_application_id()) WITH CHECK ("catalog_product_groups"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "catalog_product_revisions_application" ON "catalog_product_revisions" AS PERMISSIVE FOR ALL TO public USING ("catalog_product_revisions"."application_id" = current_application_id()) WITH CHECK ("catalog_product_revisions"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "catalog_product_translations_application" ON "catalog_product_translations" AS PERMISSIVE FOR ALL TO public USING ("catalog_product_translations"."application_id" = current_application_id()) WITH CHECK ("catalog_product_translations"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "catalog_products_application" ON "catalog_products" AS PERMISSIVE FOR ALL TO public USING ("catalog_products"."application_id" = current_application_id()) WITH CHECK ("catalog_products"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "catalog_settings_application" ON "catalog_settings" AS PERMISSIVE FOR ALL TO public USING ("catalog_settings"."application_id" = current_application_id()) WITH CHECK ("catalog_settings"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "purchases_application" ON "purchases" AS RESTRICTIVE FOR ALL TO public USING ("purchases"."application_id" = current_application_id()) WITH CHECK ("purchases"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "subscriptions_application" ON "subscriptions" AS RESTRICTIVE FOR ALL TO public USING ("subscriptions"."application_id" = current_application_id()) WITH CHECK ("subscriptions"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "contact_messages_application" ON "contact_messages" AS PERMISSIVE FOR ALL TO public USING ("contact_messages"."application_id" = current_application_id()) WITH CHECK ("contact_messages"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "contact_settings_application" ON "contact_settings" AS PERMISSIVE FOR ALL TO public USING ("contact_settings"."application_id" = current_application_id()) WITH CHECK ("contact_settings"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "contact_topics_application" ON "contact_topics" AS PERMISSIVE FOR ALL TO public USING ("contact_topics"."application_id" = current_application_id()) WITH CHECK ("contact_topics"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "app_collections_application" ON "app_collections" AS PERMISSIVE FOR ALL TO public USING ("app_collections"."application_id" = current_application_id()) WITH CHECK ("app_collections"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "app_records_application" ON "app_records" AS RESTRICTIVE FOR ALL TO public USING ("app_records"."application_id" = current_application_id()) WITH CHECK ("app_records"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "early_access_profiles_application" ON "early_access_profiles" AS PERMISSIVE FOR ALL TO public USING ("early_access_profiles"."application_id" = current_application_id()) WITH CHECK ("early_access_profiles"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "early_access_requests_application" ON "early_access_requests" AS PERMISSIVE FOR ALL TO public USING ("early_access_requests"."application_id" = current_application_id()) WITH CHECK ("early_access_requests"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "early_access_settings_application" ON "early_access_settings" AS PERMISSIVE FOR ALL TO public USING ("early_access_settings"."application_id" = current_application_id()) WITH CHECK ("early_access_settings"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "auth_accounts_application" ON "auth_accounts" AS PERMISSIVE FOR ALL TO public USING ("auth_accounts"."application_id" = current_application_id()) WITH CHECK ("auth_accounts"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "auth_sessions_application" ON "auth_sessions" AS PERMISSIVE FOR ALL TO public USING ("auth_sessions"."application_id" = current_application_id()) WITH CHECK ("auth_sessions"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "auth_users_application" ON "auth_users" AS PERMISSIVE FOR ALL TO public USING ("auth_users"."application_id" = current_application_id()) WITH CHECK ("auth_users"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "auth_verifications_application" ON "auth_verifications" AS PERMISSIVE FOR ALL TO public USING ("auth_verifications"."application_id" = current_application_id()) WITH CHECK ("auth_verifications"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "authentication_attempts_application" ON "authentication_attempts" AS PERMISSIVE FOR ALL TO public USING ("authentication_attempts"."application_id" = current_application_id()) WITH CHECK ("authentication_attempts"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "identity_settings_application" ON "identity_settings" AS PERMISSIVE FOR ALL TO public USING ("identity_settings"."application_id" = current_application_id()) WITH CHECK ("identity_settings"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "oauth_providers_application" ON "oauth_providers" AS PERMISSIVE FOR ALL TO public USING ("oauth_providers"."application_id" = current_application_id()) WITH CHECK ("oauth_providers"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "email_settings_application" ON "email_settings" AS PERMISSIVE FOR ALL TO public USING ("email_settings"."application_id" = current_application_id()) WITH CHECK ("email_settings"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "email_templates_application" ON "email_templates" AS PERMISSIVE FOR ALL TO public USING ("email_templates"."application_id" = current_application_id()) WITH CHECK ("email_templates"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "auto_created_organizations_application" ON "auto_created_organizations" AS PERMISSIVE FOR ALL TO public USING ("auto_created_organizations"."application_id" = current_application_id()) WITH CHECK ("auto_created_organizations"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "organization_access_requests_application" ON "organization_access_requests" AS RESTRICTIVE FOR ALL TO public USING ("organization_access_requests"."application_id" = current_application_id()) WITH CHECK ("organization_access_requests"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "organization_activity_application" ON "organization_activity" AS RESTRICTIVE FOR ALL TO public USING ("organization_activity"."application_id" = current_application_id()) WITH CHECK ("organization_activity"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "organization_invitations_application" ON "organization_invitations" AS RESTRICTIVE FOR ALL TO public USING ("organization_invitations"."application_id" = current_application_id()) WITH CHECK ("organization_invitations"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "organization_memberships_application" ON "organization_memberships" AS RESTRICTIVE FOR ALL TO public USING ("organization_memberships"."application_id" = current_application_id()) WITH CHECK ("organization_memberships"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "organization_settings_application" ON "organization_settings" AS PERMISSIVE FOR ALL TO public USING ("organization_settings"."application_id" = current_application_id()) WITH CHECK ("organization_settings"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "organizations_application" ON "organizations" AS RESTRICTIVE FOR ALL TO public USING ("organizations"."application_id" = current_application_id()) WITH CHECK ("organizations"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "roles_application" ON "roles" AS PERMISSIVE FOR ALL TO public USING ("roles"."application_id" = current_application_id()) WITH CHECK ("roles"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "project_access_requests_application" ON "project_access_requests" AS RESTRICTIVE FOR ALL TO public USING ("project_access_requests"."application_id" = current_application_id()) WITH CHECK ("project_access_requests"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "project_invitations_application" ON "project_invitations" AS RESTRICTIVE FOR ALL TO public USING ("project_invitations"."application_id" = current_application_id()) WITH CHECK ("project_invitations"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "project_members_application" ON "project_members" AS RESTRICTIVE FOR ALL TO public USING ("project_members"."application_id" = current_application_id()) WITH CHECK ("project_members"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "project_pins_application" ON "project_pins" AS RESTRICTIVE FOR ALL TO public USING ("project_pins"."application_id" = current_application_id()) WITH CHECK ("project_pins"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "project_settings_application" ON "project_settings" AS PERMISSIVE FOR ALL TO public USING ("project_settings"."application_id" = current_application_id()) WITH CHECK ("project_settings"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "projects_application" ON "projects" AS RESTRICTIVE FOR ALL TO public USING ("projects"."application_id" = current_application_id()) WITH CHECK ("projects"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "credit_grants_application" ON "credit_grants" AS RESTRICTIVE FOR ALL TO public USING ("credit_grants"."application_id" = current_application_id()) WITH CHECK ("credit_grants"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "credit_ledger_application" ON "credit_ledger" AS RESTRICTIVE FOR ALL TO public USING ("credit_ledger"."application_id" = current_application_id()) WITH CHECK ("credit_ledger"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "credit_reservations_application" ON "credit_reservations" AS RESTRICTIVE FOR ALL TO public USING ("credit_reservations"."application_id" = current_application_id()) WITH CHECK ("credit_reservations"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "usage_accounts_application" ON "usage_accounts" AS RESTRICTIVE FOR ALL TO public USING ("usage_accounts"."application_id" = current_application_id()) WITH CHECK ("usage_accounts"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "usage_daily_aggregates_application" ON "usage_daily_aggregates" AS RESTRICTIVE FOR ALL TO public USING ("usage_daily_aggregates"."application_id" = current_application_id()) WITH CHECK ("usage_daily_aggregates"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "usage_events_application" ON "usage_events" AS RESTRICTIVE FOR ALL TO public USING ("usage_events"."application_id" = current_application_id()) WITH CHECK ("usage_events"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "usage_meters_application" ON "usage_meters" AS PERMISSIVE FOR ALL TO public USING ("usage_meters"."application_id" = current_application_id()) WITH CHECK ("usage_meters"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "usage_pricing_versions_application" ON "usage_pricing_versions" AS PERMISSIVE FOR ALL TO public USING ("usage_pricing_versions"."application_id" = current_application_id()) WITH CHECK ("usage_pricing_versions"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "usage_settings_application" ON "usage_settings" AS PERMISSIVE FOR ALL TO public USING ("usage_settings"."application_id" = current_application_id()) WITH CHECK ("usage_settings"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "usage_source_credentials_application" ON "usage_source_credentials" AS PERMISSIVE FOR ALL TO public USING ("usage_source_credentials"."application_id" = current_application_id()) WITH CHECK ("usage_source_credentials"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "usage_sources_application" ON "usage_sources" AS PERMISSIVE FOR ALL TO public USING ("usage_sources"."application_id" = current_application_id()) WITH CHECK ("usage_sources"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "webhook_deliveries_application" ON "webhook_deliveries" AS PERMISSIVE FOR ALL TO public USING ("webhook_deliveries"."application_id" = current_application_id()) WITH CHECK ("webhook_deliveries"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "webhook_delivery_attempts_application" ON "webhook_delivery_attempts" AS PERMISSIVE FOR ALL TO public USING ("webhook_delivery_attempts"."application_id" = current_application_id()) WITH CHECK ("webhook_delivery_attempts"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "webhook_endpoints_application" ON "webhook_endpoints" AS PERMISSIVE FOR ALL TO public USING ("webhook_endpoints"."application_id" = current_application_id()) WITH CHECK ("webhook_endpoints"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "webhook_events_application" ON "webhook_events" AS PERMISSIVE FOR ALL TO public USING ("webhook_events"."application_id" = current_application_id()) WITH CHECK ("webhook_events"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "webhook_settings_application" ON "webhook_settings" AS PERMISSIVE FOR ALL TO public USING ("webhook_settings"."application_id" = current_application_id()) WITH CHECK ("webhook_settings"."application_id" = current_application_id());--> statement-breakpoint
-- Row level security is forced on every application-owned table (#324), so that it also applies
-- to the tables' owner.
ALTER TABLE "api_keys" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app_collections" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app_records" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "auth_accounts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "auth_sessions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "auth_users" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "auth_verifications" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "authentication_attempts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "auto_created_organizations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_checkout_links" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_checkouts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_coupon_mappings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_customers" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_discounts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_price_mappings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_promotion_codes" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_provider_configurations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_purchases" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_redemptions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_revenue_entries" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_scheduled_actions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_settings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_subscriptions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_webhook_events" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "catalog_allocations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "catalog_markets" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "catalog_prices" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "catalog_product_groups" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "catalog_product_revisions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "catalog_product_translations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "catalog_products" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "catalog_settings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "contact_messages" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "contact_settings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "contact_topics" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "credit_grants" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "credit_ledger" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "credit_reservations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "early_access_profiles" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "early_access_requests" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "early_access_settings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "email_settings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "email_templates" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "identity_settings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "oauth_providers" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "organization_access_requests" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "organization_activity" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "organization_invitations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "organization_memberships" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "organization_settings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "organizations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "project_access_requests" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "project_invitations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "project_members" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "project_pins" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "project_settings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "projects" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "purchases" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "roles" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "subscriptions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "usage_accounts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "usage_daily_aggregates" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "usage_events" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "usage_meters" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "usage_pricing_versions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "usage_settings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "usage_source_credentials" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "usage_sources" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "webhook_deliveries" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "webhook_delivery_attempts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "webhook_endpoints" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "webhook_events" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "webhook_settings" FORCE ROW LEVEL SECURITY;
