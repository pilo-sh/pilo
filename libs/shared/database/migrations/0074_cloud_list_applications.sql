-- The applications a person administers, for the cloud operator's gateway (#370): Pilo's site
-- shows them to the developer who signed in there. Read only, so not audited; run only by the role
-- the operator grants, like the other cloud functions (docs/DEPLOY.md → Cloud functions).
CREATE FUNCTION "cloud"."list_applications"(p_external_id text)
RETURNS TABLE (id text, slug text, name text, role text, created_at timestamp with time zone)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  person text;
  previous_admin text := current_setting('app.admin_id', true);
BEGIN
  PERFORM cloud.check_admin(p_external_id, 'read-only');
  SELECT a.id INTO person FROM public.admins a WHERE a.external_id = p_external_id;
  IF person IS NULL THEN
    RETURN;
  END IF;
  -- The person's memberships in every application (admin_memberships_own).
  PERFORM set_config('app.admin_id', person, true);
  RETURN QUERY
    SELECT app.id, app.slug, app.name, m.role, app.created_at
    FROM public.admin_memberships m
    JOIN public.applications app ON app.id = m.application_id
    WHERE m.admin_id = person
    ORDER BY app.name, app.id;
  PERFORM set_config('app.admin_id', coalesce(previous_admin, ''), true);
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION "cloud"."list_applications"(text) FROM PUBLIC, CURRENT_USER;
