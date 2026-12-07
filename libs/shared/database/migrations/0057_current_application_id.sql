-- The application of the current transaction (#324): the `app.application_id` session setting, or
-- the default application when it is not set (DEFAULT_APPLICATION_ID, checked by a test). The
-- default of every application_id column, so that a row lands in the application it is written
-- for without the code naming it; a self-hosted instance never sets it.
CREATE FUNCTION "current_application_id"() RETURNS text
	LANGUAGE sql STABLE PARALLEL SAFE
	SET search_path = pg_catalog
	AS $$ SELECT coalesce(nullif(current_setting('app.application_id', true), ''), 'app_00000000000000000000000000') $$;
