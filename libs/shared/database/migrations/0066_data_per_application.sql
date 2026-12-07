-- Application data per application (#324): a collection's key names it within its application, a
-- record belongs to a collection of its own application, and a key row holds its record's
-- application through its foreign key, so that unique values hold per application.
-- Foreign keys go first, then what they rely on; everything is rebuilt in the reverse order.
ALTER TABLE "app_record_keys" DROP CONSTRAINT "app_record_keys_record_fk";--> statement-breakpoint
ALTER TABLE "app_records" DROP CONSTRAINT "app_records_collection_app_collections_key_fk";--> statement-breakpoint
ALTER TABLE "app_records" DROP CONSTRAINT "app_records_id_collection_unique";--> statement-breakpoint
ALTER TABLE "app_records" DROP CONSTRAINT "app_records_collection_owner_slot_unique";--> statement-breakpoint
DROP INDEX "app_record_keys_unique_value";--> statement-breakpoint
DROP INDEX "app_record_keys_lookup_idx";--> statement-breakpoint
ALTER TABLE "app_collections" DROP CONSTRAINT "app_collections_pkey";--> statement-breakpoint
ALTER TABLE "app_collections" ADD CONSTRAINT "app_collections_pk" PRIMARY KEY("application_id","key");--> statement-breakpoint
ALTER TABLE "app_records" ADD CONSTRAINT "app_records_id_collection_unique" UNIQUE("id","collection","application_id");--> statement-breakpoint
ALTER TABLE "app_records" ADD CONSTRAINT "app_records_collection_owner_slot_unique" UNIQUE("application_id","collection","owner_slot");--> statement-breakpoint
ALTER TABLE "app_records" ADD CONSTRAINT "app_records_collection_fk" FOREIGN KEY ("application_id","collection") REFERENCES "public"."app_collections"("application_id","key") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_record_keys" ADD COLUMN "application_id" text DEFAULT current_application_id() NOT NULL;--> statement-breakpoint
ALTER TABLE "app_record_keys" ADD CONSTRAINT "app_record_keys_record_fk" FOREIGN KEY ("record_id","collection","application_id") REFERENCES "public"."app_records"("id","collection","application_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "app_record_keys_unique_value" ON "app_record_keys" USING btree ("application_id","collection","field","value") WHERE "app_record_keys"."unique";--> statement-breakpoint
CREATE INDEX "app_record_keys_lookup_idx" ON "app_record_keys" USING btree ("application_id","collection","field","value");--> statement-breakpoint
CREATE POLICY "app_record_keys_application" ON "app_record_keys" AS RESTRICTIVE FOR ALL TO public USING ("app_record_keys"."application_id" = current_application_id()) WITH CHECK ("app_record_keys"."application_id" = current_application_id());
