ALTER TABLE "api_keys" ADD COLUMN "application_id" text DEFAULT current_application_id() NOT NULL;--> statement-breakpoint
ALTER TABLE "auth_accounts" ADD COLUMN "application_id" text DEFAULT current_application_id() NOT NULL;--> statement-breakpoint
ALTER TABLE "auth_sessions" ADD COLUMN "application_id" text DEFAULT current_application_id() NOT NULL;--> statement-breakpoint
ALTER TABLE "auth_users" ADD COLUMN "application_id" text DEFAULT current_application_id() NOT NULL;--> statement-breakpoint
ALTER TABLE "auth_verifications" ADD COLUMN "application_id" text DEFAULT current_application_id() NOT NULL;--> statement-breakpoint
ALTER TABLE "authentication_attempts" ADD COLUMN "application_id" text DEFAULT current_application_id() NOT NULL;--> statement-breakpoint
ALTER TABLE "identity_settings" ADD COLUMN "application_id" text DEFAULT current_application_id() NOT NULL;--> statement-breakpoint
ALTER TABLE "oauth_providers" ADD COLUMN "application_id" text DEFAULT current_application_id() NOT NULL;