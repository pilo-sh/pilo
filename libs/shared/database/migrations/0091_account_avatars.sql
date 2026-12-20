-- Account avatars (ADR-027): a photo per account, uploaded by the person, kept in PostgreSQL and
-- deleted with the account. Additive: the previous release ignores the table.
CREATE TABLE "account_avatars" (
	"account_id" text PRIMARY KEY NOT NULL,
	"application_id" text DEFAULT current_application_id() NOT NULL,
	"id" text NOT NULL,
	"content_type" text NOT NULL,
	"bytes" "bytea" NOT NULL,
	"digest" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "account_avatars_id_unique" UNIQUE("id"),
	CONSTRAINT "account_avatars_content_type_check" CHECK ("account_avatars"."content_type" in ('image/png', 'image/jpeg', 'image/webp'))
);
--> statement-breakpoint
ALTER TABLE "account_avatars" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "account_avatars" ADD CONSTRAINT "account_avatars_account_fk" FOREIGN KEY ("account_id") REFERENCES "public"."auth_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "account_avatars_application" ON "account_avatars" AS PERMISSIVE FOR ALL TO public USING ("account_avatars"."application_id" = current_application_id()) WITH CHECK ("account_avatars"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "account_avatars_presented" ON "account_avatars" AS PERMISSIVE FOR SELECT TO public USING ("account_avatars"."id" = current_setting('app.account_avatar_id', true));
--> statement-breakpoint
-- Application-owned tables force row level security (#324). The public route reads an avatar by
-- its random id through the presented policy, whatever its application. Read only.
ALTER TABLE "account_avatars" FORCE ROW LEVEL SECURITY;
