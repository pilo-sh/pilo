CREATE TABLE "billing_coupon_mappings" (
	"id" text PRIMARY KEY NOT NULL,
	"discount_id" text NOT NULL,
	"provider_configuration_id" text NOT NULL,
	"external_coupon_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "billing_coupon_mappings_discount_configuration_unique" UNIQUE("discount_id","provider_configuration_id")
);
--> statement-breakpoint
CREATE TABLE "billing_redemptions" (
	"id" text PRIMARY KEY NOT NULL,
	"discount_id" text NOT NULL,
	"promotion_code_id" text NOT NULL,
	"checkout_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "billing_redemptions_checkout_unique" UNIQUE("checkout_id")
);
--> statement-breakpoint
ALTER TABLE "billing_checkouts" ADD COLUMN "discount_id" text;--> statement-breakpoint
ALTER TABLE "billing_checkouts" ADD COLUMN "promotion_code_id" text;--> statement-breakpoint
ALTER TABLE "billing_checkouts" ADD COLUMN "promotion_code" text;--> statement-breakpoint
ALTER TABLE "billing_checkouts" ADD COLUMN "discount_amount" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "billing_coupon_mappings" ADD CONSTRAINT "billing_coupon_mappings_discount_id_billing_discounts_id_fk" FOREIGN KEY ("discount_id") REFERENCES "public"."billing_discounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_coupon_mappings" ADD CONSTRAINT "billing_coupon_mappings_provider_configuration_id_billing_provider_configurations_id_fk" FOREIGN KEY ("provider_configuration_id") REFERENCES "public"."billing_provider_configurations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_redemptions" ADD CONSTRAINT "billing_redemptions_discount_id_billing_discounts_id_fk" FOREIGN KEY ("discount_id") REFERENCES "public"."billing_discounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_redemptions" ADD CONSTRAINT "billing_redemptions_promotion_code_id_billing_promotion_codes_id_fk" FOREIGN KEY ("promotion_code_id") REFERENCES "public"."billing_promotion_codes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_redemptions" ADD CONSTRAINT "billing_redemptions_checkout_id_billing_checkouts_id_fk" FOREIGN KEY ("checkout_id") REFERENCES "public"."billing_checkouts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "billing_redemptions_discount_idx" ON "billing_redemptions" USING btree ("discount_id");--> statement-breakpoint
CREATE INDEX "billing_redemptions_promotion_code_idx" ON "billing_redemptions" USING btree ("promotion_code_id");--> statement-breakpoint
ALTER TABLE "billing_checkouts" ADD CONSTRAINT "billing_checkouts_discount_id_billing_discounts_id_fk" FOREIGN KEY ("discount_id") REFERENCES "public"."billing_discounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_checkouts" ADD CONSTRAINT "billing_checkouts_promotion_code_id_billing_promotion_codes_id_fk" FOREIGN KEY ("promotion_code_id") REFERENCES "public"."billing_promotion_codes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_checkouts" ADD CONSTRAINT "billing_checkouts_discount_check" CHECK (("billing_checkouts"."discount_id" is null and "billing_checkouts"."promotion_code_id" is null and "billing_checkouts"."promotion_code" is null and "billing_checkouts"."discount_amount" = 0) or ("billing_checkouts"."discount_id" is not null and "billing_checkouts"."promotion_code_id" is not null and "billing_checkouts"."promotion_code" is not null and "billing_checkouts"."discount_amount" >= 0));