-- Two-factor authentication of accounts (#432): the encrypted TOTP secret and the hashed recovery
-- codes of each account, and the sign-ins waiting for their second step (pending tokens, stored as
-- digests). Additive: the previous release ignores both tables.
CREATE TABLE "auth_two_factor_challenges" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"application_id" text DEFAULT current_application_id() NOT NULL,
	"user_id" text NOT NULL,
	"first_step" text NOT NULL,
	"failures" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "auth_two_factor_challenges" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "auth_two_factors" (
	"user_id" text PRIMARY KEY NOT NULL,
	"application_id" text DEFAULT current_application_id() NOT NULL,
	"secret_encrypted" text NOT NULL,
	"enabled_at" timestamp with time zone,
	"last_used_step" bigint,
	"recovery_code_hashes" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "auth_two_factors" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "auth_two_factor_challenges" ADD CONSTRAINT "auth_two_factor_challenges_user_id_auth_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."auth_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth_two_factors" ADD CONSTRAINT "auth_two_factors_user_id_auth_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."auth_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "auth_two_factor_challenges_user_id_idx" ON "auth_two_factor_challenges" USING btree ("user_id");--> statement-breakpoint
CREATE POLICY "auth_two_factor_challenges_application" ON "auth_two_factor_challenges" AS PERMISSIVE FOR ALL TO public USING ("auth_two_factor_challenges"."application_id" = current_application_id()) WITH CHECK ("auth_two_factor_challenges"."application_id" = current_application_id());--> statement-breakpoint
CREATE POLICY "auth_two_factors_application" ON "auth_two_factors" AS PERMISSIVE FOR ALL TO public USING ("auth_two_factors"."application_id" = current_application_id()) WITH CHECK ("auth_two_factors"."application_id" = current_application_id());--> statement-breakpoint
-- Application-owned tables force row level security, like their sibling identity tables (#324).
ALTER TABLE "auth_two_factor_challenges" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "auth_two_factors" FORCE ROW LEVEL SECURITY;
