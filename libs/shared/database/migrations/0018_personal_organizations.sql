ALTER TABLE "organizations" ALTER COLUMN "name" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "personal_organization_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "auto_create_personal_organization" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "team_organizations_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "kind" text DEFAULT 'TEAM' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "organizations_personal_account_unique" ON "organizations" USING btree ("created_by") WHERE "organizations"."kind" = 'PERSONAL' and "organizations"."deleted_at" is null;--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_kind_check" CHECK ("organizations"."kind" in ('PERSONAL', 'TEAM'));--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_team_name_check" CHECK ("organizations"."kind" = 'PERSONAL' or "organizations"."name" is not null);