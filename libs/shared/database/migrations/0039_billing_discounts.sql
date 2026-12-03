CREATE TABLE "billing_discounts" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"percent_off" smallint,
	"amount_off" integer,
	"currency" text,
	"duration" text NOT NULL,
	"duration_months" smallint,
	"product_ids" jsonb NOT NULL,
	"max_redemptions" integer,
	"expires_at" timestamp with time zone,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "billing_discounts_value_check" CHECK (("billing_discounts"."percent_off" is not null and "billing_discounts"."amount_off" is null and "billing_discounts"."currency" is null) or ("billing_discounts"."percent_off" is null and "billing_discounts"."amount_off" is not null and "billing_discounts"."currency" is not null)),
	CONSTRAINT "billing_discounts_duration_check" CHECK (("billing_discounts"."duration" = 'REPEATING' and "billing_discounts"."duration_months" is not null) or ("billing_discounts"."duration" in ('ONCE', 'FOREVER') and "billing_discounts"."duration_months" is null))
);
--> statement-breakpoint
CREATE TABLE "billing_promotion_codes" (
	"id" text PRIMARY KEY NOT NULL,
	"discount_id" text NOT NULL,
	"code" text NOT NULL,
	"code_key" text NOT NULL,
	"max_redemptions" integer,
	"expires_at" timestamp with time zone,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "billing_promotion_codes_code_key_unique" UNIQUE("code_key")
);
--> statement-breakpoint
ALTER TABLE "billing_promotion_codes" ADD CONSTRAINT "billing_promotion_codes_discount_id_billing_discounts_id_fk" FOREIGN KEY ("discount_id") REFERENCES "public"."billing_discounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "billing_promotion_codes_discount_idx" ON "billing_promotion_codes" USING btree ("discount_id");