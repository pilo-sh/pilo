-- Each application holds its own copy of the roles, built-in ones included, under the same ids
-- (#324): a role's key and name hold within its application, and every reference to a role is a
-- role of the same application. The project tables' foreign keys exist in SQL only (the projects
-- domain does not declare another domain's table); PostgreSQL named the former primary key roles_pkey.
ALTER TABLE "organization_access_requests" DROP CONSTRAINT "organization_access_requests_role_fk";--> statement-breakpoint
ALTER TABLE "organization_invitations" DROP CONSTRAINT "organization_invitations_role_fk";--> statement-breakpoint
ALTER TABLE "organization_memberships" DROP CONSTRAINT "organization_memberships_role_fk";--> statement-breakpoint
ALTER TABLE "project_members" DROP CONSTRAINT "project_members_role_fk";--> statement-breakpoint
ALTER TABLE "project_invitations" DROP CONSTRAINT "project_invitations_role_fk";--> statement-breakpoint
ALTER TABLE "project_access_requests" DROP CONSTRAINT "project_access_requests_role_fk";--> statement-breakpoint
ALTER TABLE "roles" DROP CONSTRAINT "roles_key_unique";--> statement-breakpoint
ALTER TABLE "roles" DROP CONSTRAINT "roles_scope_name_unique";--> statement-breakpoint
ALTER TABLE "roles" DROP CONSTRAINT "roles_pkey";--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_pk" PRIMARY KEY("application_id","id");--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_key_unique" UNIQUE("application_id","key");--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_scope_name_unique" UNIQUE("application_id","scope","name");--> statement-breakpoint
ALTER TABLE "organization_access_requests" ADD CONSTRAINT "organization_access_requests_role_fk" FOREIGN KEY ("application_id","role_id") REFERENCES "public"."roles"("application_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_invitations" ADD CONSTRAINT "organization_invitations_role_fk" FOREIGN KEY ("application_id","role_id") REFERENCES "public"."roles"("application_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_memberships" ADD CONSTRAINT "organization_memberships_role_fk" FOREIGN KEY ("application_id","role_id") REFERENCES "public"."roles"("application_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_role_fk" FOREIGN KEY ("application_id","role_id") REFERENCES "public"."roles"("application_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_invitations" ADD CONSTRAINT "project_invitations_role_fk" FOREIGN KEY ("application_id","role_id") REFERENCES "public"."roles"("application_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_access_requests" ADD CONSTRAINT "project_access_requests_role_fk" FOREIGN KEY ("application_id","role_id") REFERENCES "public"."roles"("application_id","id") ON DELETE restrict ON UPDATE no action;
