CREATE TABLE "usage_source_credentials" (
	"api_key_id" text PRIMARY KEY NOT NULL,
	"source_key" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "usage_source_credentials" ADD CONSTRAINT "usage_source_credentials_source_key_usage_sources_key_fk" FOREIGN KEY ("source_key") REFERENCES "public"."usage_sources"("key") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "usage_source_credentials_source_idx" ON "usage_source_credentials" USING btree ("source_key");