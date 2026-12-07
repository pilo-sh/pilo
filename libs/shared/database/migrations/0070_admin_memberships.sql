-- The applications each admin administers, with their role in each (#326). Existing admins become
-- admins of the default application, with the role they hold.
CREATE TABLE "admin_memberships" (
	"application_id" text DEFAULT current_application_id() NOT NULL,
	"admin_id" text NOT NULL,
	"role" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "admin_memberships_pk" PRIMARY KEY("application_id","admin_id"),
	CONSTRAINT "admin_memberships_role_check" CHECK ("admin_memberships"."role" in ('owner', 'admin', 'read-only'))
);
--> statement-breakpoint
ALTER TABLE "admin_memberships" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "admin_memberships" ADD CONSTRAINT "admin_memberships_admin_id_admins_id_fk" FOREIGN KEY ("admin_id") REFERENCES "public"."admins"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_memberships_admin_id_idx" ON "admin_memberships" USING btree ("admin_id");--> statement-breakpoint
CREATE POLICY "admin_memberships_application" ON "admin_memberships" AS PERMISSIVE FOR ALL TO public USING ("admin_memberships"."application_id" = current_application_id()) WITH CHECK ("admin_memberships"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "admin_memberships_own" ON "admin_memberships" AS PERMISSIVE FOR SELECT TO public USING ("admin_memberships"."admin_id" = current_setting('app.admin_id', true));--> statement-breakpoint
ALTER TABLE "admin_memberships" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- The default application, for the policy's check on the rows below (local to the transaction).
SELECT set_config('app.application_id', 'app_00000000000000000000000000', true);--> statement-breakpoint
INSERT INTO "admin_memberships" ("application_id", "admin_id", "role", "created_at")
SELECT 'app_00000000000000000000000000', "id", "role", "created_at" FROM "admins";
