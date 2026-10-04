-- Provider types and options (#26). Providers configured before this migration were built-in
-- ones whose id is their type (google, github): they are backfilled before NOT NULL applies.
ALTER TABLE "oauth_providers" ALTER COLUMN "client_secret_encrypted" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "oauth_providers" ADD COLUMN "type" text;--> statement-breakpoint
ALTER TABLE "oauth_providers" ADD COLUMN "display_name" text;--> statement-breakpoint
ALTER TABLE "oauth_providers" ADD COLUMN "private_key_encrypted" text;--> statement-breakpoint
ALTER TABLE "oauth_providers" ADD COLUMN "options" jsonb;--> statement-breakpoint
UPDATE "oauth_providers" SET "type" = "provider", "display_name" = "provider", "options" = '{}'::jsonb;--> statement-breakpoint
ALTER TABLE "oauth_providers" ALTER COLUMN "type" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "oauth_providers" ALTER COLUMN "display_name" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "oauth_providers" ALTER COLUMN "options" SET NOT NULL;
