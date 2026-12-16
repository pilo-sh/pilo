-- The full webhook address Pilo registered at the provider (#459), so that the console shows it
-- as it is. Additive and nullable: existing configurations, and those whose endpoint was
-- registered by hand, keep null; the previous release ignores the column.
ALTER TABLE "billing_provider_configurations" ADD COLUMN "webhook_url" text;
