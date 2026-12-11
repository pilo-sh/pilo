-- Groups of applications an operator manages (ADR-022 § 9, #442): a group named by the operator's
-- own id, the applications it holds (one group at most per application) and the role each person
-- holds in it, which is their role in every application of the group. Instance-level like the
-- applications and the admins: no `application_id`, so no row level security policy and nothing
-- for the purge of an application. Nothing changes for an instance without any group.
CREATE TABLE "application_group_applications" (
	"grouped_application_id" text PRIMARY KEY NOT NULL,
	"group_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "application_group_memberships" (
	"group_id" text NOT NULL,
	"admin_id" text NOT NULL,
	"role" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "application_group_memberships_pk" PRIMARY KEY("group_id","admin_id"),
	CONSTRAINT "application_group_memberships_role_check" CHECK ("application_group_memberships"."role" in ('owner', 'admin', 'read-only'))
);
--> statement-breakpoint
CREATE TABLE "application_groups" (
	"id" text PRIMARY KEY NOT NULL,
	"external_id" text NOT NULL,
	"name" text,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "application_groups_external_id_unique" UNIQUE("external_id")
);
--> statement-breakpoint
ALTER TABLE "application_group_applications" ADD CONSTRAINT "application_group_applications_group_id_application_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."application_groups"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_group_memberships" ADD CONSTRAINT "application_group_memberships_group_id_application_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."application_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_group_memberships" ADD CONSTRAINT "application_group_memberships_admin_id_admins_id_fk" FOREIGN KEY ("admin_id") REFERENCES "public"."admins"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "application_group_applications_group_id_idx" ON "application_group_applications" USING btree ("group_id");--> statement-breakpoint
CREATE INDEX "application_group_memberships_admin_id_idx" ON "application_group_memberships" USING btree ("admin_id");