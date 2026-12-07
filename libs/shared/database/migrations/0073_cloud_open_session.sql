-- One-time sign-in tokens the cloud operator opens for a person (#325): the console exchanges one
-- for the person's session (POST /v1/admin/session/exchange). Stored as a digest only.
CREATE TABLE "admin_sign_in_tokens" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"admin_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "admin_sign_in_tokens" ADD CONSTRAINT "admin_sign_in_tokens_admin_id_admins_id_fk" FOREIGN KEY ("admin_id") REFERENCES "public"."admins"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_sign_in_tokens_admin_id_idx" ON "admin_sign_in_tokens" USING btree ("admin_id");
--> statement-breakpoint
-- A one-time sign-in token for the person the operator knows as p_external_id, valid one minute;
-- returned once, stored as its SHA-256 digest (hex), as the console's session tokens are. Refused
-- (no_data_found, P0002) when the person administers no application. Spent tokens are deleted by
-- the exchange, expired ones here.
CREATE FUNCTION "cloud"."open_session"(p_external_id text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  person text;
  random_bytes bytea := uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid())
    || uuid_send(gen_random_uuid());
  token_bytes bytea := ''::bytea;
  token text;
  previous_admin text := current_setting('app.admin_id', true);
BEGIN
  PERFORM cloud.check_admin(p_external_id, 'read-only');
  SELECT id INTO person FROM public.admins WHERE external_id = p_external_id;
  -- The person's memberships in every application (admin_memberships_own).
  PERFORM set_config('app.admin_id', coalesce(person, ''), true);
  IF person IS NULL OR NOT EXISTS (
    SELECT FROM public.admin_memberships WHERE admin_id = person
  ) THEN
    RAISE EXCEPTION 'no such admin' USING ERRCODE = 'no_data_found';
  END IF;
  PERFORM set_config('app.admin_id', coalesce(previous_admin, ''), true);
  -- 256 random bits: each UUID's bytes but its version and variant ones.
  FOR i IN 0..47 LOOP
    IF i % 16 NOT IN (6, 8) AND length(token_bytes) < 32 THEN
      token_bytes := token_bytes || substring(random_bytes FROM i + 1 FOR 1);
    END IF;
  END LOOP;
  token := rtrim(translate(encode(token_bytes, 'base64'), E'+/\n', '-_'), '=');
  DELETE FROM public.admin_sign_in_tokens WHERE expires_at <= now();
  INSERT INTO public.admin_sign_in_tokens (token_hash, admin_id, created_at, expires_at)
  VALUES (encode(sha256(convert_to(token, 'UTF8')), 'hex'), person, now(), now() + interval '60 seconds');
  PERFORM cloud.record('open_session', 201, p_external_id, jsonb_build_object('adminId', person));
  RETURN token;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION "cloud"."open_session"(text) FROM PUBLIC, CURRENT_USER;
