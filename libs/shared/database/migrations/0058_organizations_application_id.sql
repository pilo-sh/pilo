ALTER TABLE "auto_created_organizations" ADD COLUMN "application_id" text DEFAULT current_application_id() NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_access_requests" ADD COLUMN "application_id" text DEFAULT current_application_id() NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_activity" ADD COLUMN "application_id" text DEFAULT current_application_id() NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_invitations" ADD COLUMN "application_id" text DEFAULT current_application_id() NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_memberships" ADD COLUMN "application_id" text DEFAULT current_application_id() NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "application_id" text DEFAULT current_application_id() NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "application_id" text DEFAULT current_application_id() NOT NULL;--> statement-breakpoint
ALTER TABLE "roles" ADD COLUMN "application_id" text DEFAULT current_application_id() NOT NULL;