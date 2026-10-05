CREATE TABLE "project_members" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"account_id" text NOT NULL,
	"role_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "project_members_project_account_unique" UNIQUE("project_id","account_id")
);
--> statement-breakpoint
ALTER TABLE "project_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "project_pins" (
	"account_id" text NOT NULL,
	"project_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "project_pins_pk" PRIMARY KEY("account_id","project_id")
);
--> statement-breakpoint
ALTER TABLE "project_pins" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "project_settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"default_visibility" text NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "project_settings_single_row_check" CHECK ("project_settings"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"name" text NOT NULL,
	"visibility" text NOT NULL,
	"external_reference" text,
	"metadata" jsonb NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" text,
	CONSTRAINT "projects_visibility_check" CHECK ("projects"."visibility" in ('organization', 'restricted'))
);
--> statement-breakpoint
ALTER TABLE "projects" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_project_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_pins" ADD CONSTRAINT "project_pins_project_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "project_members_account_idx" ON "project_members" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "projects_organization_updated_idx" ON "projects" USING btree ("organization_id","updated_at");--> statement-breakpoint
CREATE POLICY "project_members_tenant_isolation" ON "project_members" AS PERMISSIVE FOR ALL TO public USING ("project_members"."organization_id" = current_setting('app.organization_id', true) or "project_members"."project_id" = current_setting('app.project_id', true) or "project_members"."account_id" = current_setting('app.account_id', true));--> statement-breakpoint
CREATE POLICY "project_pins_owner_isolation" ON "project_pins" AS PERMISSIVE FOR ALL TO public USING ("project_pins"."account_id" = current_setting('app.account_id', true));--> statement-breakpoint
CREATE POLICY "projects_tenant_isolation" ON "projects" AS PERMISSIVE FOR ALL TO public USING ("projects"."organization_id" = current_setting('app.organization_id', true) or "projects"."id" = current_setting('app.project_id', true) or "projects"."id" in (select project_id from project_members where account_id = current_setting('app.account_id', true)));--> statement-breakpoint
-- Row level security also applies to the table owner (see 0007_organizations.sql).
ALTER TABLE "projects" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "project_members" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "project_pins" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Integrity only, across domains: an assigned project role cannot be deleted (the
-- organizations domain reports ROLE_IN_USE). Not declared in the Drizzle schema, which does
-- not import other domains' tables.
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_role_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE restrict ON UPDATE no action;
