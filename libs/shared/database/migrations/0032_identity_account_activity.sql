ALTER TABLE "auth_users" ADD COLUMN "email_verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "auth_users" ADD COLUMN "last_signed_in_at" timestamp with time zone;