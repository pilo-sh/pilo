-- Admins the cloud operator manages (#325): known by the operator's id for the person, without a
-- password, so they never sign in with one; every admin has one or the other.
ALTER TABLE "admins" ALTER COLUMN "password_hash" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "admins" ADD COLUMN "external_id" text;--> statement-breakpoint
ALTER TABLE "admins" ADD CONSTRAINT "admins_external_id_unique" UNIQUE("external_id");--> statement-breakpoint
ALTER TABLE "admins" ADD CONSTRAINT "admins_credential_check" CHECK ("admins"."password_hash" is not null or "admins"."external_id" is not null);--> statement-breakpoint
-- The functions reserved for the cloud operator's gateway (#325, docs/DEPLOY.md → Cloud functions).
-- Nobody may run them by default, not even the database user that owns them: the operator's
-- infrastructure grants EXECUTE to its own role on a cloud instance, and a self-hosted instance
-- never does. They run as their owner (SECURITY DEFINER, fixed search_path), name the application
-- they act in, restore the caller's setting, and record each success in the security audit log.
CREATE SCHEMA "cloud";--> statement-breakpoint
REVOKE ALL ON SCHEMA "cloud" FROM PUBLIC;--> statement-breakpoint
-- An id in the platform's format (libs/shared/ids): a ULID in lowercase Crockford base32. The 80
-- random bits come from random version 4 UUIDs, skipping their version and variant bytes.
CREATE FUNCTION "cloud"."new_id"(prefix text) RETURNS text
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  alphabet constant text := '0123456789abcdefghjkmnpqrstvwxyz';
  remaining bigint := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
  random_bytes bytea := uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid());
  random_offsets constant int[] := ARRAY[0, 1, 2, 3, 4, 5, 9, 10, 16, 17, 18, 19, 20, 21, 25, 26];
  output text := '';
  offset_ int;
BEGIN
  FOR i IN 1..10 LOOP
    output := substr(alphabet, (remaining % 32)::int + 1, 1) || output;
    remaining := remaining / 32;
  END LOOP;
  FOREACH offset_ IN ARRAY random_offsets LOOP
    output := output || substr(alphabet, get_byte(random_bytes, offset_) % 32 + 1, 1);
  END LOOP;
  RETURN prefix || '_' || output;
END $$;--> statement-breakpoint
-- A success recorded in the security audit log, under the role that called (ADR-013 § 10).
-- Runs as its caller: only the functions below, as their owner, can write it.
CREATE FUNCTION "cloud"."record"(operation text, status integer, external_id text, details jsonb)
RETURNS void LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO public.security_audit_events
    (id, event, action, result, status, credential, subject, actor, details)
  VALUES
    (cloud.new_id('aud'), 'cloud.operation', operation, 'success', status, 'cloud', external_id,
     session_user, details);
$$;--> statement-breakpoint
-- Checks shared by the functions: each raises invalid_parameter_value (22023) with its reason.
CREATE FUNCTION "cloud"."check_admin"(external_id text, role text) RETURNS void
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF external_id IS NULL OR external_id !~ '^[A-Za-z0-9._:@|-]{1,255}$' THEN
    RAISE EXCEPTION 'invalid external id' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF role IS NULL OR role NOT IN ('owner', 'admin', 'read-only') THEN
    RAISE EXCEPTION 'unknown admin role' USING ERRCODE = 'invalid_parameter_value';
  END IF;
END $$;--> statement-breakpoint
-- Creates an application with its own copy of the built-in roles, under the default application's
-- ids, as migration 0007 seeds them (#324). Returns its id. A slug already taken raises
-- unique_violation (23505).
CREATE FUNCTION "cloud"."create_application"(p_slug text, p_name text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  application text := cloud.new_id('app');
  clean_name text := btrim(p_name);
  previous text := current_setting('app.application_id', true);
BEGIN
  IF p_slug IS NULL OR p_slug !~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$' THEN
    RAISE EXCEPTION 'invalid application slug' USING ERRCODE = 'invalid_parameter_value';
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
-- Makes the person the operator knows as p_external_id an admin of the application, without a
-- password; creates them the first time, and refreshes their email and name otherwise. Returns
-- their admin id. An unknown application raises no_data_found (P0002); a person already admin
-- there, or an email another admin holds, raises unique_violation (23505).
CREATE FUNCTION "cloud"."create_admin"(
  p_application_id text, p_external_id text, p_email text, p_name text, p_role text
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  person text;
  clean_email text := lower(btrim(p_email));
  clean_name text := btrim(p_name);
  is_default boolean := p_application_id = 'app_00000000000000000000000000';
  previous text := current_setting('app.application_id', true);
BEGIN
  PERFORM cloud.check_admin(p_external_id, p_role);
  IF clean_email IS NULL OR position('@' IN clean_email) = 0 OR length(clean_email) > 254 THEN
    RAISE EXCEPTION 'invalid email address' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF clean_name IS NULL OR length(clean_name) NOT BETWEEN 1 AND 120 THEN
    RAISE EXCEPTION 'a name has 1 to 120 characters' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF NOT EXISTS (SELECT FROM public.applications WHERE id = p_application_id) THEN
    RAISE EXCEPTION 'unknown application' USING ERRCODE = 'no_data_found';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('platform.admins.roster'));
  SELECT id INTO person FROM public.admins WHERE external_id = p_external_id;
  IF person IS NULL THEN
    person := cloud.new_id('adm');
    -- The admins role column is the default application's role, for releases before #326.
    INSERT INTO public.admins (id, email, name, role, password_hash, external_id, created_at, updated_at)
    VALUES (person, clean_email, clean_name, CASE WHEN is_default THEN p_role ELSE 'read-only' END,
      NULL, p_external_id, now(), now());
  ELSE
    UPDATE public.admins SET email = clean_email, name = clean_name, updated_at = now(),
      role = CASE WHEN is_default THEN p_role ELSE role END
    WHERE id = person;
  END IF;
  PERFORM set_config('app.application_id', p_application_id, true);
  INSERT INTO public.admin_memberships (application_id, admin_id, role, created_at)
  VALUES (p_application_id, person, p_role, now());
  PERFORM set_config('app.application_id', coalesce(previous, ''), true);
  PERFORM cloud.record('create_admin', 201, p_external_id,
    jsonb_build_object('applicationId', p_application_id, 'adminId', person, 'role', p_role));
  RETURN person;
END $$;--> statement-breakpoint
-- The admin's role in the application. The application keeps an owner: demoting its last one
-- raises check_violation (23514). An admin unknown there raises no_data_found (P0002).
CREATE FUNCTION "cloud"."set_admin_role"(p_application_id text, p_external_id text, p_role text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  person text;
  current_role_ text;
  previous text := current_setting('app.application_id', true);
BEGIN
  PERFORM cloud.check_admin(p_external_id, p_role);
  PERFORM pg_advisory_xact_lock(hashtext('platform.admins.roster'));
  SELECT id INTO person FROM public.admins WHERE external_id = p_external_id;
  PERFORM set_config('app.application_id', coalesce(p_application_id, ''), true);
  SELECT role INTO current_role_ FROM public.admin_memberships
  WHERE application_id = p_application_id AND admin_id = person;
  IF current_role_ IS NULL THEN
    RAISE EXCEPTION 'no such admin in this application' USING ERRCODE = 'no_data_found';
  END IF;
  IF current_role_ = 'owner' AND p_role <> 'owner' AND (
    SELECT count(*) FROM public.admin_memberships
    WHERE application_id = p_application_id AND role = 'owner'
  ) <= 1 THEN
    RAISE EXCEPTION 'an application keeps an owner' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE public.admin_memberships SET role = p_role
  WHERE application_id = p_application_id AND admin_id = person;
  IF p_application_id = 'app_00000000000000000000000000' THEN
    UPDATE public.admins SET role = p_role, updated_at = now() WHERE id = person;
  END IF;
  PERFORM set_config('app.application_id', coalesce(previous, ''), true);
  PERFORM cloud.record('set_admin_role', 200, p_external_id,
    jsonb_build_object('applicationId', p_application_id, 'adminId', person, 'role', p_role));
END $$;--> statement-breakpoint
-- Takes the admin out of the application; a person left without any application is removed, with
-- their sessions. The application keeps an owner, as above; an admin unknown there raises
-- no_data_found (P0002).
CREATE FUNCTION "cloud"."remove_admin"(p_application_id text, p_external_id text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  person text;
  current_role_ text;
  previous text := current_setting('app.application_id', true);
  previous_admin text := current_setting('app.admin_id', true);
BEGIN
  PERFORM cloud.check_admin(p_external_id, 'read-only');
  PERFORM pg_advisory_xact_lock(hashtext('platform.admins.roster'));
  SELECT id INTO person FROM public.admins WHERE external_id = p_external_id;
  PERFORM set_config('app.application_id', coalesce(p_application_id, ''), true);
  SELECT role INTO current_role_ FROM public.admin_memberships
  WHERE application_id = p_application_id AND admin_id = person;
  IF current_role_ IS NULL THEN
    RAISE EXCEPTION 'no such admin in this application' USING ERRCODE = 'no_data_found';
  END IF;
  IF current_role_ = 'owner' AND (
    SELECT count(*) FROM public.admin_memberships
    WHERE application_id = p_application_id AND role = 'owner'
  ) <= 1 THEN
    RAISE EXCEPTION 'an application keeps an owner' USING ERRCODE = 'check_violation';
  END IF;
  DELETE FROM public.admin_memberships
  WHERE application_id = p_application_id AND admin_id = person;
  -- The person's memberships in every application (admin_memberships_own).
  PERFORM set_config('app.admin_id', person, true);
  IF NOT EXISTS (SELECT FROM public.admin_memberships WHERE admin_id = person) THEN
    DELETE FROM public.admins WHERE id = person;
  END IF;
  PERFORM set_config('app.admin_id', coalesce(previous_admin, ''), true);
  PERFORM set_config('app.application_id', coalesce(previous, ''), true);
  PERFORM cloud.record('remove_admin', 204, p_external_id,
    jsonb_build_object('applicationId', p_application_id, 'adminId', person));
END $$;--> statement-breakpoint
-- The helpers run only inside the functions; the functions only for the role the operator grants.
REVOKE ALL ON FUNCTION "cloud"."new_id"(text), "cloud"."record"(text, integer, text, jsonb),
  "cloud"."check_admin"(text, text) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION "cloud"."create_application"(text, text),
  "cloud"."create_admin"(text, text, text, text, text),
  "cloud"."set_admin_role"(text, text, text), "cloud"."remove_admin"(text, text)
  FROM PUBLIC, CURRENT_USER;
