-- A provider's webhook names its configuration by key, in no application: the configurations of
-- that key are found whatever their application, and the signature tells which one is meant
-- (#464). Read only.
CREATE POLICY "billing_provider_configurations_presented" ON "billing_provider_configurations" AS PERMISSIVE FOR SELECT TO public USING ("billing_provider_configurations"."key" = current_setting('app.billing_configuration_key', true));