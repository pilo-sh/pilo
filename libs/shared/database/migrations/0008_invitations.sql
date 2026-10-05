CREATE TABLE "organization_access_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"account_id" text NOT NULL,
	"message" text,
	"status" text NOT NULL,
	"role_id" text,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "organization_access_requests_status_check" CHECK ("organization_access_requests"."status" in ('pending', 'accepted', 'refused', 'cancelled'))
);
--> statement-breakpoint
ALTER TABLE "organization_access_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "organization_invitations" (
	"id" text PRIMARY KEY NOT NULL,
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
	CONSTRAINT "organization_invitations_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "organization_invitations_status_check" CHECK ("organization_invitations"."status" in ('pending', 'accepted', 'declined', 'revoked'))
);
--> statement-breakpoint
ALTER TABLE "organization_invitations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "invitation_url_template" text;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "access_request_url_template" text;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "invitations_grant_access" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_access_requests" ADD CONSTRAINT "organization_access_requests_organization_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_access_requests" ADD CONSTRAINT "organization_access_requests_role_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_invitations" ADD CONSTRAINT "organization_invitations_organization_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_invitations" ADD CONSTRAINT "organization_invitations_role_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "organization_access_requests_pending_account_unique" ON "organization_access_requests" USING btree ("organization_id","account_id") WHERE "organization_access_requests"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "organization_access_requests_account_idx" ON "organization_access_requests" USING btree ("account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "organization_invitations_pending_email_unique" ON "organization_invitations" USING btree ("organization_id","email") WHERE "organization_invitations"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "organization_invitations_email_idx" ON "organization_invitations" USING btree ("email");--> statement-breakpoint
CREATE POLICY "organization_access_requests_tenant_isolation" ON "organization_access_requests" AS PERMISSIVE FOR ALL TO public USING ("organization_access_requests"."organization_id" = current_setting('app.organization_id', true) or "organization_access_requests"."account_id" = current_setting('app.account_id', true));--> statement-breakpoint
CREATE POLICY "organization_invitations_tenant_isolation" ON "organization_invitations" AS PERMISSIVE FOR ALL TO public USING ("organization_invitations"."organization_id" = current_setting('app.organization_id', true) or "organization_invitations"."token_hash" = current_setting('app.token_hash', true) or "organization_invitations"."email" = current_setting('app.account_email', true));--> statement-breakpoint
ALTER POLICY "organizations_tenant_isolation" ON "organizations" TO public USING ("organizations"."id" = current_setting('app.organization_id', true) or "organizations"."id" in (select organization_id from organization_memberships where account_id = current_setting('app.account_id', true)) or "organizations"."id" in (select organization_id from organization_invitations where token_hash = current_setting('app.token_hash', true) or email = current_setting('app.account_email', true)));--> statement-breakpoint
-- Row level security also applies to the table owner (see 0007_organizations.sql).
ALTER TABLE "organization_invitations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "organization_access_requests" FORCE ROW LEVEL SECURITY;
