CREATE TABLE "catalog_allocations" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"subscription_id" text,
	"purchase_id" text,
	"unit" text NOT NULL,
	"amount" bigint NOT NULL,
	"reason" text NOT NULL,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"idempotency_key" text,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "catalog_allocations_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
ALTER TABLE "catalog_allocations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "catalog_markets" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"countries" text[] NOT NULL,
	"currency" text NOT NULL,
	"active" boolean NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "catalog_markets_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "catalog_offer_groups" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"selection" text NOT NULL,
	"default_offer_id" text,
	"default_price_id" text,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "catalog_offer_groups_key_unique" UNIQUE("key"),
	CONSTRAINT "catalog_offer_groups_selection_check" CHECK ("catalog_offer_groups"."selection" in ('SINGLE', 'MULTIPLE'))
);
--> statement-breakpoint
CREATE TABLE "catalog_offer_revisions" (
	"id" text PRIMARY KEY NOT NULL,
	"offer_id" text NOT NULL,
	"number" integer NOT NULL,
	"entitlements" jsonb NOT NULL,
	"allocations" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "catalog_offer_revisions_offer_number_unique" UNIQUE("offer_id","number")
);
--> statement-breakpoint
CREATE TABLE "catalog_offer_translations" (
	"revision_id" text NOT NULL,
	"locale" text NOT NULL,
	"name" text NOT NULL,
	"short_description" text,
	"description" text,
	"highlights" text[] NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "catalog_offer_translations_pk" PRIMARY KEY("revision_id","locale")
);
--> statement-breakpoint
CREATE TABLE "catalog_offers" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"group_id" text,
	"current_revision" integer NOT NULL,
	"active" boolean NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "catalog_offers_key_unique" UNIQUE("key"),
	CONSTRAINT "catalog_offers_kind_check" CHECK ("catalog_offers"."kind" in ('plan', 'add_on', 'service'))
);
--> statement-breakpoint
CREATE TABLE "catalog_prices" (
	"id" text PRIMARY KEY NOT NULL,
	"offer_id" text NOT NULL,
	"market_id" text,
	"type" text NOT NULL,
	"amount" bigint NOT NULL,
	"currency" text NOT NULL,
	"interval" text,
	"interval_count" integer NOT NULL,
	"active" boolean NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "catalog_prices_type_check" CHECK ("catalog_prices"."type" in ('recurring', 'one_time'))
);
--> statement-breakpoint
CREATE TABLE "catalog_settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"primary_group_id" text,
	"default_locale" text NOT NULL,
	"supported_locales" text[] NOT NULL,
	"upgrade_timing" text NOT NULL,
	"downgrade_timing" text NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "catalog_settings_single_row_check" CHECK ("catalog_settings"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "purchases" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"offer_id" text NOT NULL,
	"revision_id" text NOT NULL,
	"price_id" text NOT NULL,
	"quantity" integer NOT NULL,
	"status" text NOT NULL,
	"purchased_at" timestamp with time zone NOT NULL,
	"refunded_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "purchases_status_check" CHECK ("purchases"."status" in ('completed', 'refunded'))
);
--> statement-breakpoint
ALTER TABLE "purchases" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "subscriptions" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"offer_id" text NOT NULL,
	"revision_id" text NOT NULL,
	"price_id" text NOT NULL,
	"quantity" integer NOT NULL,
	"status" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"billing_anchor" timestamp with time zone NOT NULL,
	"current_period_start" timestamp with time zone NOT NULL,
	"current_period_end" timestamp with time zone NOT NULL,
	"allocated_until" timestamp with time zone NOT NULL,
	"pending_change" jsonb,
	"canceled_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "subscriptions_status_check" CHECK ("subscriptions"."status" in ('active', 'canceled', 'ended'))
);
--> statement-breakpoint
ALTER TABLE "subscriptions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "catalog_offer_revisions" ADD CONSTRAINT "catalog_offer_revisions_offer_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."catalog_offers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_offer_translations" ADD CONSTRAINT "catalog_offer_translations_revision_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."catalog_offer_revisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_offers" ADD CONSTRAINT "catalog_offers_group_fk" FOREIGN KEY ("group_id") REFERENCES "public"."catalog_offer_groups"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_prices" ADD CONSTRAINT "catalog_prices_offer_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."catalog_offers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_prices" ADD CONSTRAINT "catalog_prices_market_fk" FOREIGN KEY ("market_id") REFERENCES "public"."catalog_markets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_offer_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."catalog_offers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_revision_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."catalog_offer_revisions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_price_fk" FOREIGN KEY ("price_id") REFERENCES "public"."catalog_prices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_offer_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."catalog_offers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_revision_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."catalog_offer_revisions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_price_fk" FOREIGN KEY ("price_id") REFERENCES "public"."catalog_prices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "catalog_allocations_organization_idx" ON "catalog_allocations" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "purchases_organization_idx" ON "purchases" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "purchases_revision_idx" ON "purchases" USING btree ("revision_id");--> statement-breakpoint
CREATE INDEX "subscriptions_organization_idx" ON "subscriptions" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "subscriptions_revision_idx" ON "subscriptions" USING btree ("revision_id");--> statement-breakpoint
CREATE POLICY "catalog_allocations_tenant_isolation" ON "catalog_allocations" AS PERMISSIVE FOR ALL TO public USING ("catalog_allocations"."organization_id" = current_setting('app.organization_id', true) or current_setting('app.cross_tenant', true) = 'on');--> statement-breakpoint
CREATE POLICY "purchases_tenant_isolation" ON "purchases" AS PERMISSIVE FOR ALL TO public USING ("purchases"."organization_id" = current_setting('app.organization_id', true) or current_setting('app.cross_tenant', true) = 'on');--> statement-breakpoint
CREATE POLICY "subscriptions_tenant_isolation" ON "subscriptions" AS PERMISSIVE FOR ALL TO public USING ("subscriptions"."organization_id" = current_setting('app.organization_id', true) or current_setting('app.cross_tenant', true) = 'on');--> statement-breakpoint
-- Row level security also applies to the table owner (see 0007_organizations.sql).
ALTER TABLE "subscriptions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "purchases" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "catalog_allocations" FORCE ROW LEVEL SECURITY;
