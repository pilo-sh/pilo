CREATE TABLE "credit_reservations" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"source_key" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"payload_hash" text NOT NULL,
	"reference" text,
	"amount_micro" bigint NOT NULL,
	"consumed_micro" bigint NOT NULL,
	"status" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"closed_at" timestamp with time zone,
	CONSTRAINT "credit_reservations_source_key_unique" UNIQUE("source_key","idempotency_key")
);
--> statement-breakpoint
ALTER TABLE "credit_reservations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "usage_events" ADD COLUMN "reservation_id" text;--> statement-breakpoint
ALTER TABLE "usage_settings" ADD COLUMN "reservation_policy" text DEFAULT 'DENY_OVER_AVAILABLE' NOT NULL;--> statement-breakpoint
ALTER TABLE "usage_settings" ADD COLUMN "debt_limit_micro" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "usage_settings" ADD COLUMN "reservation_default_ttl_seconds" integer DEFAULT 3600 NOT NULL;--> statement-breakpoint
ALTER TABLE "usage_settings" ADD COLUMN "reservation_max_ttl_seconds" integer DEFAULT 86400 NOT NULL;--> statement-breakpoint
CREATE INDEX "credit_reservations_organization_status_idx" ON "credit_reservations" USING btree ("organization_id","status");--> statement-breakpoint
CREATE POLICY "credit_reservations_tenant_isolation" ON "credit_reservations" AS PERMISSIVE FOR ALL TO public USING ("organization_id" = current_setting('app.organization_id', true));--> statement-breakpoint
ALTER TABLE "credit_reservations" FORCE ROW LEVEL SECURITY;