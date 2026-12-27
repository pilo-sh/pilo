-- Admins' sales emails (#544): the events each admin of an application asked to be told about,
-- and where the worker stopped reading the application's outbox. Additive: the previous release
-- ignores both tables.
CREATE TABLE "operator_notification_cursors" (
	"application_id" text PRIMARY KEY DEFAULT current_application_id() NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"event_id" text NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "operator_notification_cursors" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "operator_notification_preferences" (
	"application_id" text DEFAULT current_application_id() NOT NULL,
	"admin_id" text NOT NULL,
	"events" jsonb NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "operator_notification_preferences_pkey" PRIMARY KEY("application_id","admin_id")
);
--> statement-breakpoint
ALTER TABLE "operator_notification_preferences" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "operator_notification_cursors_application" ON "operator_notification_cursors" AS PERMISSIVE FOR ALL TO public USING ("operator_notification_cursors"."application_id" = current_application_id()) WITH CHECK ("operator_notification_cursors"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "operator_notification_preferences_application" ON "operator_notification_preferences" AS PERMISSIVE FOR ALL TO public USING ("operator_notification_preferences"."application_id" = current_application_id()) WITH CHECK ("operator_notification_preferences"."application_id" = current_application_id());
--> statement-breakpoint
-- Application-owned tables force row level security (#324).
ALTER TABLE "operator_notification_cursors" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "operator_notification_preferences" FORCE ROW LEVEL SECURITY;
