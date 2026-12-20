-- Organization logos (ADR-026): an uploaded image per organization, kept in PostgreSQL, and the
-- address an organization shows (an uploaded image's path or the application's own https URL).
-- Additive: the previous release ignores the table and the column.
CREATE TABLE "organization_logos" (
	"organization_id" text PRIMARY KEY NOT NULL,
	"application_id" text DEFAULT current_application_id() NOT NULL,
	"id" text NOT NULL,
	"content_type" text NOT NULL,
	"bytes" "bytea" NOT NULL,
	"digest" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "organization_logos_id_unique" UNIQUE("id"),
	CONSTRAINT "organization_logos_content_type_check" CHECK ("organization_logos"."content_type" in ('image/png', 'image/jpeg', 'image/webp'))
);
--> statement-breakpoint
ALTER TABLE "organization_logos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "logo_url" text;--> statement-breakpoint
ALTER TABLE "organization_logos" ADD CONSTRAINT "organization_logos_organization_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "organization_logos_application" ON "organization_logos" AS PERMISSIVE FOR ALL TO public USING ("organization_logos"."application_id" = current_application_id()) WITH CHECK ("organization_logos"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "organization_logos_presented" ON "organization_logos" AS PERMISSIVE FOR SELECT TO public USING ("organization_logos"."id" = current_setting('app.organization_logo_id', true));
--> statement-breakpoint
-- Application-owned tables force row level security (#324). The public route reads a logo by its
-- random id through the presented policy, whatever its application. Read only.
ALTER TABLE "organization_logos" FORCE ROW LEVEL SECURITY;
