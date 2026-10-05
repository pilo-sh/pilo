CREATE TABLE "auto_created_organizations" (
	"account_id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "organization_memberships" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"account_id" text NOT NULL,
	"role_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "organization_memberships_organization_account_unique" UNIQUE("organization_id","account_id")
);
--> statement-breakpoint
ALTER TABLE "organization_memberships" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "organization_settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"auto_create_organization" boolean NOT NULL,
	"default_organization_name" text NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "organization_settings_single_row_check" CHECK ("organization_settings"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" text
);
--> statement-breakpoint
ALTER TABLE "organizations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "roles" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text,
	"name" text NOT NULL,
	"scope" text NOT NULL,
	"permissions" text[] NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "roles_key_unique" UNIQUE("key"),
	CONSTRAINT "roles_scope_name_unique" UNIQUE("scope","name"),
	CONSTRAINT "roles_scope_check" CHECK ("roles"."scope" in ('organization', 'project'))
);
--> statement-breakpoint
ALTER TABLE "organization_memberships" ADD CONSTRAINT "organization_memberships_organization_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_memberships" ADD CONSTRAINT "organization_memberships_role_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "organization_memberships_account_idx" ON "organization_memberships" USING btree ("account_id");--> statement-breakpoint
CREATE POLICY "organization_memberships_tenant_isolation" ON "organization_memberships" AS PERMISSIVE FOR ALL TO public USING ("organization_memberships"."organization_id" = current_setting('app.organization_id', true) or "organization_memberships"."account_id" = current_setting('app.account_id', true));--> statement-breakpoint
CREATE POLICY "organizations_tenant_isolation" ON "organizations" AS PERMISSIVE FOR ALL TO public USING ("organizations"."id" = current_setting('app.organization_id', true) or "organizations"."id" in (select organization_id from organization_memberships where account_id = current_setting('app.account_id', true)));--> statement-breakpoint
-- Row level security also applies to the table owner (the API's database user may own the
-- tables). Superusers and BYPASSRLS roles still bypass it: docs/DEPLOY.md → Database user.
ALTER TABLE "organizations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "organization_memberships" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Built-in roles (BUILT_IN_ROLES in libs/domains/organizations, checked by a test).
INSERT INTO "roles" ("id", "key", "name", "scope", "permissions", "created_at", "updated_at") VALUES
	('rol_builtin_owner', 'owner', 'Owner', 'organization', ARRAY['organization.update', 'organization.delete', 'members.invite', 'members.manage', 'billing.manage', 'projects.create', 'projects.view_all', 'project.view', 'project.edit', 'project.delete', 'project.share'], now(), now()),
	('rol_builtin_admin', 'admin', 'Admin', 'organization', ARRAY['organization.update', 'members.invite', 'members.manage', 'projects.create', 'projects.view_all', 'project.view', 'project.edit', 'project.delete', 'project.share'], now(), now()),
	('rol_builtin_member', 'member', 'Member', 'organization', ARRAY['projects.create', 'project.view', 'project.edit'], now(), now()),
	('rol_builtin_editor', 'editor', 'Editor', 'project', ARRAY['project.view', 'project.edit', 'project.share'], now(), now()),
	('rol_builtin_viewer', 'viewer', 'Viewer', 'project', ARRAY['project.view'], now(), now());
