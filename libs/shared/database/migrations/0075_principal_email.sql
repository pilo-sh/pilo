-- An admin's email is unique among those who sign in with a password. One the cloud operator
-- manages (external_id) is identified by that id: its email is a display copy, which no longer
-- collides with an admin's or another's (#377, ADR-022 § 4).
ALTER TABLE "admins" DROP CONSTRAINT "admins_email_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "admins_email_unique" ON "admins" USING btree ("email") WHERE "admins"."external_id" is null;