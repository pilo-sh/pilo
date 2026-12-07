-- Text primary keys hold within each application (#324). PostgreSQL named the former primary keys
-- <table>_pkey; the usage source of a credential must be one of its own application.
ALTER TABLE "usage_source_credentials" DROP CONSTRAINT "usage_source_credentials_source_key_usage_sources_key_fk";
--> statement-breakpoint
ALTER TABLE "contact_topics" DROP CONSTRAINT "contact_topics_pkey";--> statement-breakpoint
ALTER TABLE "early_access_profiles" DROP CONSTRAINT "early_access_profiles_pkey";--> statement-breakpoint
ALTER TABLE "oauth_providers" DROP CONSTRAINT "oauth_providers_pkey";--> statement-breakpoint
ALTER TABLE "usage_meters" DROP CONSTRAINT "usage_meters_pkey";--> statement-breakpoint
ALTER TABLE "usage_pricing_versions" DROP CONSTRAINT "usage_pricing_versions_pkey";--> statement-breakpoint
ALTER TABLE "usage_sources" DROP CONSTRAINT "usage_sources_pkey";--> statement-breakpoint
ALTER TABLE "contact_topics" ADD CONSTRAINT "contact_topics_pk" PRIMARY KEY("application_id","code");--> statement-breakpoint
ALTER TABLE "early_access_profiles" ADD CONSTRAINT "early_access_profiles_pk" PRIMARY KEY("application_id","code");--> statement-breakpoint
ALTER TABLE "oauth_providers" ADD CONSTRAINT "oauth_providers_pk" PRIMARY KEY("application_id","provider");--> statement-breakpoint
ALTER TABLE "usage_meters" ADD CONSTRAINT "usage_meters_pk" PRIMARY KEY("application_id","key");--> statement-breakpoint
ALTER TABLE "usage_pricing_versions" ADD CONSTRAINT "usage_pricing_versions_pk" PRIMARY KEY("application_id","number");--> statement-breakpoint
ALTER TABLE "usage_sources" ADD CONSTRAINT "usage_sources_pk" PRIMARY KEY("application_id","key");--> statement-breakpoint
ALTER TABLE "usage_source_credentials" ADD CONSTRAINT "usage_source_credentials_source_fk" FOREIGN KEY ("application_id","source_key") REFERENCES "public"."usage_sources"("application_id","key") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "authentication_attempts" DROP CONSTRAINT "authentication_attempts_pkey";
--> statement-breakpoint
ALTER TABLE "authentication_attempts" ADD CONSTRAINT "authentication_attempts_pkey" PRIMARY KEY("application_id","scope","subject_hash");--> statement-breakpoint
ALTER TABLE "email_templates" DROP CONSTRAINT "email_templates_pkey";
--> statement-breakpoint
ALTER TABLE "email_templates" ADD CONSTRAINT "email_templates_pkey" PRIMARY KEY("application_id","type","locale");