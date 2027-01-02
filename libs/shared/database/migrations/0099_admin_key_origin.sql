-- Admin keys the operator makes for a principal (ADR-030): who made a key, and the operator's
-- authorization it was made for, spent once per application. Additive: the previous release
-- ignores both columns, and its keys read as made in the console.
ALTER TABLE "admin_api_keys" ADD COLUMN "origin" text DEFAULT 'console' NOT NULL;--> statement-breakpoint
ALTER TABLE "admin_api_keys" ADD COLUMN "grant_id" text;--> statement-breakpoint
ALTER TABLE "admin_api_keys" ADD CONSTRAINT "admin_api_keys_application_grant_unique" UNIQUE("application_id","grant_id");