CREATE TABLE "billing_checkout_links" (
	"id" text PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"name" text NOT NULL,
	"catalog_price_id" text NOT NULL,
	"quantity" integer NOT NULL,
	"promotion_code_id" text,
	"success_url_template" text,
	"cancel_url_template" text,
	"expires_at" timestamp with time zone,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "billing_checkout_links_token_unique" UNIQUE("token")
);
--> statement-breakpoint
ALTER TABLE "billing_settings" ADD COLUMN "checkout_link_url_template" text;--> statement-breakpoint
ALTER TABLE "billing_checkout_links" ADD CONSTRAINT "billing_checkout_links_promotion_code_id_billing_promotion_codes_id_fk" FOREIGN KEY ("promotion_code_id") REFERENCES "public"."billing_promotion_codes"("id") ON DELETE no action ON UPDATE no action;