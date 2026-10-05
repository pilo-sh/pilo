CREATE TABLE "credit_grants" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"origin" text NOT NULL,
	"allocation_id" text,
	"reason" text,
	"amount_micro" bigint NOT NULL,
	"remaining_micro" bigint NOT NULL,
	"granted_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone,
	CONSTRAINT "credit_grants_allocation_unique" UNIQUE("allocation_id")
);
--> statement-breakpoint
ALTER TABLE "credit_grants" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "credit_ledger" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"kind" text NOT NULL,
	"amount_micro" bigint NOT NULL,
	"grant_id" text,
	"usage_event_id" text,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "credit_ledger" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "usage_accounts" (
	"organization_id" text PRIMARY KEY NOT NULL,
	"debt_micro" bigint NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "usage_accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "usage_daily_aggregates" (
	"organization_id" text NOT NULL,
	"day" date NOT NULL,
	"meter" text NOT NULL,
	"project_key" text DEFAULT '' NOT NULL,
	"quantity_micro" bigint NOT NULL,
	"cost_micro" bigint NOT NULL,
	"lines" integer NOT NULL,
	CONSTRAINT "usage_daily_aggregates_pk" PRIMARY KEY("organization_id","day","meter","project_key")
);
--> statement-breakpoint
ALTER TABLE "usage_daily_aggregates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "usage_events" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"source" text NOT NULL,
	"external_id" text NOT NULL,
	"project_id" text,
	"occurred_at" timestamp with time zone NOT NULL,
	"items" jsonb NOT NULL,
	"pricing_version" integer,
	"cost_micro" bigint NOT NULL,
	"payload_hash" text NOT NULL,
	"metadata" jsonb NOT NULL,
	"recorded_at" timestamp with time zone NOT NULL,
	CONSTRAINT "usage_events_source_external_id_unique" UNIQUE("source","external_id")
);
--> statement-breakpoint
ALTER TABLE "usage_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "usage_meters" (
	"key" text PRIMARY KEY NOT NULL,
	"unit" text NOT NULL,
	"description" text,
	"active" boolean NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "usage_pricing_versions" (
	"number" integer PRIMARY KEY NOT NULL,
	"rules" jsonb NOT NULL,
	"published_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "usage_settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"unit_name" text NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "usage_settings_single_row_check" CHECK ("usage_settings"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "usage_sources" (
	"key" text PRIMARY KEY NOT NULL,
	"display_name" text NOT NULL,
	"active" boolean NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "credit_grants_organization_idx" ON "credit_grants" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "credit_ledger_organization_created_idx" ON "credit_ledger" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "usage_events_organization_occurred_idx" ON "usage_events" USING btree ("organization_id","occurred_at");--> statement-breakpoint
CREATE POLICY "credit_grants_tenant_isolation" ON "credit_grants" AS PERMISSIVE FOR ALL TO public USING ("organization_id" = current_setting('app.organization_id', true));--> statement-breakpoint
CREATE POLICY "credit_ledger_tenant_isolation" ON "credit_ledger" AS PERMISSIVE FOR ALL TO public USING ("organization_id" = current_setting('app.organization_id', true));--> statement-breakpoint
CREATE POLICY "usage_accounts_tenant_isolation" ON "usage_accounts" AS PERMISSIVE FOR ALL TO public USING ("organization_id" = current_setting('app.organization_id', true));--> statement-breakpoint
CREATE POLICY "usage_daily_aggregates_tenant_isolation" ON "usage_daily_aggregates" AS PERMISSIVE FOR ALL TO public USING ("organization_id" = current_setting('app.organization_id', true));--> statement-breakpoint
CREATE POLICY "usage_events_tenant_isolation" ON "usage_events" AS PERMISSIVE FOR ALL TO public USING ("organization_id" = current_setting('app.organization_id', true));--> statement-breakpoint
-- Row level security also applies to the table owner (see 0007_organizations.sql).
ALTER TABLE "usage_events" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "usage_daily_aggregates" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "usage_accounts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "credit_grants" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "credit_ledger" FORCE ROW LEVEL SECURITY;
