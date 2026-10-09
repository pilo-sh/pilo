CREATE TABLE "app_collections" (
	"key" text PRIMARY KEY NOT NULL,
	"owner" text NOT NULL,
	"one_per_owner" boolean NOT NULL,
	"policy" text NOT NULL,
	"audited" boolean NOT NULL,
	"deprecated" boolean NOT NULL,
	"max_records" integer NOT NULL,
	"fields" jsonb NOT NULL,
	"version" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "app_collections_owner_check" CHECK ("app_collections"."owner" in ('instance', 'organization', 'project')),
	CONSTRAINT "app_collections_policy_check" CHECK ("app_collections"."policy" in ('service')),
	CONSTRAINT "app_collections_one_per_owner_check" CHECK (not "app_collections"."one_per_owner" or "app_collections"."owner" <> 'instance')
);
--> statement-breakpoint
CREATE TABLE "app_record_keys" (
	"record_id" text NOT NULL,
	"collection" text NOT NULL,
	"field" text NOT NULL,
	"value" text NOT NULL,
	"unique" boolean NOT NULL,
	"organization_id" text,
	CONSTRAINT "app_record_keys_pk" PRIMARY KEY("record_id","field"),
	CONSTRAINT "app_record_keys_value_bytes_check" CHECK (octet_length("app_record_keys"."value") <= 256)
);
--> statement-breakpoint
ALTER TABLE "app_record_keys" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "app_records" (
	"id" text PRIMARY KEY NOT NULL,
	"collection" text NOT NULL,
	"organization_id" text,
	"project_id" text,
	"owner_slot" text,
	"data" jsonb NOT NULL,
	"version" integer NOT NULL,
	"definition_version" integer NOT NULL,
	"created_by" text NOT NULL,
	"updated_by" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "app_records_id_collection_unique" UNIQUE("id","collection"),
	CONSTRAINT "app_records_collection_owner_slot_unique" UNIQUE("collection","owner_slot"),
	CONSTRAINT "app_records_project_organization_check" CHECK ("app_records"."project_id" is null or "app_records"."organization_id" is not null),
	CONSTRAINT "app_records_owner_slot_check" CHECK ("app_records"."owner_slot" is null or "app_records"."owner_slot" = coalesce("app_records"."project_id", "app_records"."organization_id"))
);
--> statement-breakpoint
ALTER TABLE "app_records" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app_record_keys" ADD CONSTRAINT "app_record_keys_record_fk" FOREIGN KEY ("record_id","collection") REFERENCES "public"."app_records"("id","collection") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_records" ADD CONSTRAINT "app_records_collection_app_collections_key_fk" FOREIGN KEY ("collection") REFERENCES "public"."app_collections"("key") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "app_record_keys_unique_value" ON "app_record_keys" USING btree ("collection","field","value") WHERE "app_record_keys"."unique";--> statement-breakpoint
CREATE INDEX "app_record_keys_lookup_idx" ON "app_record_keys" USING btree ("collection","field","value");--> statement-breakpoint
CREATE INDEX "app_records_collection_organization_idx" ON "app_records" USING btree ("collection","organization_id");--> statement-breakpoint
CREATE INDEX "app_records_collection_project_idx" ON "app_records" USING btree ("collection","project_id");--> statement-breakpoint
CREATE POLICY "app_record_keys_tenant_isolation" ON "app_record_keys" AS PERMISSIVE FOR ALL TO public USING ("app_record_keys"."organization_id" = current_setting('app.organization_id', true) or current_setting('app.cross_tenant', true) = 'on');--> statement-breakpoint
CREATE POLICY "app_records_tenant_isolation" ON "app_records" AS PERMISSIVE FOR ALL TO public USING ("app_records"."organization_id" = current_setting('app.organization_id', true) or current_setting('app.cross_tenant', true) = 'on');--> statement-breakpoint
ALTER TABLE "app_records" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app_record_keys" FORCE ROW LEVEL SECURITY;