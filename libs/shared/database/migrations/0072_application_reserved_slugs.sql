-- The console names the open application by its slug, as the address's first segment (#326,
-- #360): a slug is never one of the console's own words (#325). Replacing the function keeps its
-- owner and its grants.
-- PostgreSQL replaces only a function its user may execute, and 0071 revoked that from the owner:
-- granted for the replacement and revoked right after (#373).
GRANT EXECUTE ON FUNCTION "cloud"."create_application"(text, text) TO CURRENT_USER;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "cloud"."create_application"(p_slug text, p_name text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  application text := cloud.new_id('app');
  clean_name text := btrim(p_name);
  previous text := current_setting('app.application_id', true);
BEGIN
  IF p_slug IS NULL OR p_slug !~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$' THEN
    RAISE EXCEPTION 'invalid application slug' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- A slug names the application in the console's address (/<slug>/…): never a word the console
  -- uses for its own pages, or may use.
  IF p_slug IN (
    'account', 'admin', 'admins', 'api', 'api-keys', 'app', 'apps', 'assets', 'auth', 'billing',
    'catalog', 'checkout-links', 'console', 'contact', 'customers', 'data', 'discounts', 'docs',
    'emails', 'groups', 'growth', 'health', 'help', 'identity', 'markets', 'new', 'notifications',
    'oauth', 'organizations', 'overview', 'payments', 'products', 'projects', 'roles', 'sales',
    'settings', 'setup', 'sign-in', 'sign-out', 'sign-up', 'static', 'usage', 'v1', 'webhooks'
  ) THEN
    RAISE EXCEPTION 'reserved application slug' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF clean_name IS NULL OR length(clean_name) NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'an application name has 1 to 100 characters'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  INSERT INTO public.applications (id, slug, name) VALUES (application, p_slug, clean_name);
  PERFORM set_config('app.application_id', application, true);
  INSERT INTO public.roles (application_id, id, key, name, scope, permissions, created_at, updated_at)
  SELECT application, seeded.* FROM (VALUES
    ('rol_builtin_owner', 'owner', 'Owner', 'organization', ARRAY['organization.update', 'organization.delete', 'members.invite', 'members.manage', 'billing.manage', 'projects.create', 'projects.view_all', 'project.view', 'project.edit', 'project.delete', 'project.share'], now(), now()),
    ('rol_builtin_admin', 'admin', 'Admin', 'organization', ARRAY['organization.update', 'members.invite', 'members.manage', 'projects.create', 'projects.view_all', 'project.view', 'project.edit', 'project.delete', 'project.share'], now(), now()),
    ('rol_builtin_member', 'member', 'Member', 'organization', ARRAY['projects.create', 'project.view', 'project.edit'], now(), now()),
    ('rol_builtin_editor', 'editor', 'Editor', 'project', ARRAY['project.view', 'project.edit', 'project.share'], now(), now()),
    ('rol_builtin_viewer', 'viewer', 'Viewer', 'project', ARRAY['project.view'], now(), now())
  ) AS seeded;
  PERFORM set_config('app.application_id', coalesce(previous, ''), true);
  PERFORM cloud.record('create_application', 201, NULL,
    jsonb_build_object('applicationId', application, 'slug', p_slug));
  RETURN application;
END $$;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION "cloud"."create_application"(text, text) FROM CURRENT_USER;--> statement-breakpoint
