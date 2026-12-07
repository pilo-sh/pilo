-- Settings hold one row per application (#324): the primary key becomes (application_id, id), and
-- the check on id keeps that row single within each application. PostgreSQL named the former
-- primary keys <table>_pkey.
ALTER TABLE "billing_settings" DROP CONSTRAINT "billing_settings_pkey";--> statement-breakpoint
ALTER TABLE "catalog_settings" DROP CONSTRAINT "catalog_settings_pkey";--> statement-breakpoint
ALTER TABLE "contact_settings" DROP CONSTRAINT "contact_settings_pkey";--> statement-breakpoint
ALTER TABLE "early_access_settings" DROP CONSTRAINT "early_access_settings_pkey";--> statement-breakpoint
ALTER TABLE "identity_settings" DROP CONSTRAINT "identity_settings_pkey";--> statement-breakpoint
ALTER TABLE "email_settings" DROP CONSTRAINT "email_settings_pkey";--> statement-breakpoint
ALTER TABLE "organization_settings" DROP CONSTRAINT "organization_settings_pkey";--> statement-breakpoint
ALTER TABLE "project_settings" DROP CONSTRAINT "project_settings_pkey";--> statement-breakpoint
ALTER TABLE "usage_settings" DROP CONSTRAINT "usage_settings_pkey";--> statement-breakpoint
ALTER TABLE "webhook_settings" DROP CONSTRAINT "webhook_settings_pkey";--> statement-breakpoint
ALTER TABLE "billing_settings" ADD CONSTRAINT "billing_settings_pk" PRIMARY KEY("application_id","id");--> statement-breakpoint
ALTER TABLE "catalog_settings" ADD CONSTRAINT "catalog_settings_pk" PRIMARY KEY("application_id","id");--> statement-breakpoint
ALTER TABLE "contact_settings" ADD CONSTRAINT "contact_settings_pk" PRIMARY KEY("application_id","id");--> statement-breakpoint
ALTER TABLE "early_access_settings" ADD CONSTRAINT "early_access_settings_pk" PRIMARY KEY("application_id","id");--> statement-breakpoint
ALTER TABLE "identity_settings" ADD CONSTRAINT "identity_settings_pk" PRIMARY KEY("application_id","id");--> statement-breakpoint
ALTER TABLE "email_settings" ADD CONSTRAINT "email_settings_pk" PRIMARY KEY("application_id","id");--> statement-breakpoint
ALTER TABLE "organization_settings" ADD CONSTRAINT "organization_settings_pk" PRIMARY KEY("application_id","id");--> statement-breakpoint
ALTER TABLE "project_settings" ADD CONSTRAINT "project_settings_pk" PRIMARY KEY("application_id","id");--> statement-breakpoint
ALTER TABLE "usage_settings" ADD CONSTRAINT "usage_settings_pk" PRIMARY KEY("application_id","id");--> statement-breakpoint
ALTER TABLE "webhook_settings" ADD CONSTRAINT "webhook_settings_pk" PRIMARY KEY("application_id","id");
