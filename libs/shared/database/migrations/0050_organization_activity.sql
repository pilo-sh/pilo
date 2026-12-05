CREATE TABLE "organization_activity" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"category" text NOT NULL,
	"type" text NOT NULL,
	"data" jsonb NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	CONSTRAINT "organization_activity_category_check" CHECK ("organization_activity"."category" in ('sales'))
);
--> statement-breakpoint
ALTER TABLE "organization_activity" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "organization_activity" ADD CONSTRAINT "organization_activity_organization_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "organization_activity_organization_idx" ON "organization_activity" USING btree ("organization_id","id");--> statement-breakpoint
CREATE POLICY "organization_activity_tenant_isolation" ON "organization_activity" AS PERMISSIVE FOR ALL TO public USING ("organization_activity"."organization_id" = current_setting('app.organization_id', true) or current_setting('app.cross_tenant', true) = 'on');