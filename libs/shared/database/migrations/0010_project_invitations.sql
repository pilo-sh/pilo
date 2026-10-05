CREATE TABLE "project_access_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"account_id" text NOT NULL,
	"message" text,
	"status" text NOT NULL,
	"role_id" text,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "project_access_requests_status_check" CHECK ("project_access_requests"."status" in ('pending', 'accepted', 'refused', 'cancelled'))
);
--> statement-breakpoint
ALTER TABLE "project_access_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "project_invitations" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"email" text NOT NULL,
	"role_id" text NOT NULL,
	"token_hash" text NOT NULL,
	"invited_by" text NOT NULL,
	"status" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"responded_by" text,
	"responded_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "project_invitations_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "project_invitations_status_check" CHECK ("project_invitations"."status" in ('pending', 'accepted', 'declined', 'revoked'))
);
--> statement-breakpoint
ALTER TABLE "project_invitations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "project_settings" ADD COLUMN "invitation_url_template" text;--> statement-breakpoint
ALTER TABLE "project_settings" ADD COLUMN "access_request_url_template" text;--> statement-breakpoint
ALTER TABLE "project_settings" ADD COLUMN "invitations_grant_access" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "project_access_requests" ADD CONSTRAINT "project_access_requests_project_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_invitations" ADD CONSTRAINT "project_invitations_project_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "project_access_requests_pending_account_unique" ON "project_access_requests" USING btree ("project_id","account_id") WHERE "project_access_requests"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "project_access_requests_account_idx" ON "project_access_requests" USING btree ("account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "project_invitations_pending_email_unique" ON "project_invitations" USING btree ("project_id","email") WHERE "project_invitations"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "project_invitations_email_idx" ON "project_invitations" USING btree ("email");--> statement-breakpoint
CREATE POLICY "project_access_requests_tenant_isolation" ON "project_access_requests" AS PERMISSIVE FOR ALL TO public USING ("project_access_requests"."project_id" = current_setting('app.project_id', true) or "project_access_requests"."account_id" = current_setting('app.account_id', true));--> statement-breakpoint
CREATE POLICY "project_invitations_tenant_isolation" ON "project_invitations" AS PERMISSIVE FOR ALL TO public USING ("project_invitations"."project_id" = current_setting('app.project_id', true) or "project_invitations"."token_hash" = current_setting('app.token_hash', true) or "project_invitations"."email" = current_setting('app.account_email', true));--> statement-breakpoint
ALTER POLICY "projects_tenant_isolation" ON "projects" TO public USING ("projects"."organization_id" = current_setting('app.organization_id', true) or "projects"."id" = current_setting('app.project_id', true) or "projects"."id" in (select project_id from project_members where account_id = current_setting('app.account_id', true)) or "projects"."id" in (select project_id from project_invitations where token_hash = current_setting('app.token_hash', true) or email = current_setting('app.account_email', true)));--> statement-breakpoint
-- Row level security also applies to the table owner (see 0007_organizations.sql).
ALTER TABLE "project_invitations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "project_access_requests" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Integrity only, across domains (see 0009_projects.sql): assigned project roles stay.
ALTER TABLE "project_invitations" ADD CONSTRAINT "project_invitations_role_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_access_requests" ADD CONSTRAINT "project_access_requests_role_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE restrict ON UPDATE no action;
