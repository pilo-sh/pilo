CREATE TABLE "applications" (
	"id" text PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "applications_slug_unique" UNIQUE("slug"),
	CONSTRAINT "applications_slug_format" CHECK ("applications"."slug" ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$')
);
--> statement-breakpoint
-- The default application (DEFAULT_APPLICATION_ID and DEFAULT_APPLICATION_SLUG in
-- libs/shared/database, checked by a test): every instance has it, and a self-hosted one has only it.
INSERT INTO "applications" ("id", "slug", "name", "created_at") VALUES
	('app_00000000000000000000000000', 'default', 'Default', now());
