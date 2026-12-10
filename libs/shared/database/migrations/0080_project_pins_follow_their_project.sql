-- A pin has no meaning without its project (#408): it is deleted with it. PostgreSQL cannot change
-- a foreign key's delete action in place, so the constraint is dropped and added again in this
-- migration's transaction; every existing row satisfied it and still does.
ALTER TABLE "project_pins" DROP CONSTRAINT "project_pins_project_fk";--> statement-breakpoint
ALTER TABLE "project_pins" ADD CONSTRAINT "project_pins_project_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Deleting an account left its pins behind until now: rows their policy shows to nobody, since
-- the account they name no longer exists. They are removed here; from now on the projects domain
-- removes an account's pins when the account is deleted.
-- The migration runs as the tables' owner, whom forced row level security shows no row of either
-- table: an account that cannot be seen would look deleted, and its pins would go. Both tables
-- stop being forced for these statements only, in this transaction and under the lock the change
-- takes, and nothing is deleted unless both are then read whole.
ALTER TABLE "auth_users" NO FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "project_pins" NO FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DO $$
BEGIN
	IF row_security_active('auth_users') OR row_security_active('project_pins') THEN
		RAISE NOTICE 'project pins of deleted accounts are kept: row level security hides rows from this migration';
	ELSE
		DELETE FROM "project_pins" p
		WHERE NOT EXISTS (SELECT 1 FROM "auth_users" u WHERE u."id" = p."account_id");
	END IF;
END $$;--> statement-breakpoint
ALTER TABLE "auth_users" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "project_pins" FORCE ROW LEVEL SECURITY;
