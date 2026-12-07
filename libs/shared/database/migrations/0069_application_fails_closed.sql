-- The application of the current transaction fails closed (#324): the `app.application_id`
-- setting, or null when it is not set, instead of the default application. Every request and job
-- now names its application (the pool sets it, `runInApplication`), so work that forgot to name
-- one reads nothing, and writes nothing: a row's application_id defaults to this function and is
-- not null. CREATE OR REPLACE keeps the function's grants and the policies and defaults using it.
CREATE OR REPLACE FUNCTION "current_application_id"() RETURNS text
	LANGUAGE sql STABLE PARALLEL SAFE
	SET search_path = pg_catalog
	AS $$ SELECT nullif(current_setting('app.application_id', true), '') $$;
