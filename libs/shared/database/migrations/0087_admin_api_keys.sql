-- Admin API keys (ADR-024): one application's bearer credentials of the admin API, and the
-- application each security audit event acted for, so that its admins read its events only.
-- Additive: the previous release ignores the table and the column.
CREATE TABLE "admin_api_keys" (
	"id" text PRIMARY KEY NOT NULL,
	"application_id" text DEFAULT current_application_id() NOT NULL,
	"name" text NOT NULL,
	"prefix" text NOT NULL,
	"hash" text NOT NULL,
	"scopes" text[] NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "admin_api_keys_hash_unique" UNIQUE("hash")
);
--> statement-breakpoint
ALTER TABLE "admin_api_keys" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "security_audit_events" ADD COLUMN "request_application_id" text;--> statement-breakpoint
ALTER TABLE "admin_api_keys" ADD CONSTRAINT "admin_api_keys_created_by_admins_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."admins"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_api_keys_application_id_created_at_idx" ON "admin_api_keys" USING btree ("application_id","created_at");--> statement-breakpoint
CREATE INDEX "admin_api_keys_created_by_idx" ON "admin_api_keys" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "security_audit_events_application_idx" ON "security_audit_events" USING btree ("request_application_id","occurred_at","id");--> statement-breakpoint
CREATE POLICY "admin_api_keys_application" ON "admin_api_keys" AS PERMISSIVE FOR ALL TO public USING ("admin_api_keys"."application_id" = current_application_id()) WITH CHECK ("admin_api_keys"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "admin_api_keys_presented" ON "admin_api_keys" AS PERMISSIVE FOR SELECT TO public USING ("admin_api_keys"."hash" = current_setting('app.token_hash', true));--> statement-breakpoint
-- Application-owned tables force row level security, like api_keys (#324, ADR-024).
ALTER TABLE "admin_api_keys" FORCE ROW LEVEL SECURITY;
