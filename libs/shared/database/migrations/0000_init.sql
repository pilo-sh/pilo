CREATE TABLE "api_keys" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"prefix" text NOT NULL,
	"hash" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "api_keys_hash_unique" UNIQUE("hash")
);
--> statement-breakpoint
CREATE TABLE "contact_messages" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"topic" text NOT NULL,
	"message" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "contact_topics" (
	"code" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "early_access_profiles" (
	"code" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "early_access_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"profile" text,
	"locale" text NOT NULL,
	"referral_code" text NOT NULL,
	"referred_by_code" text,
	"idea" text,
	"blocker" text,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "early_access_requests_email_unique" UNIQUE("email"),
	CONSTRAINT "early_access_requests_referral_code_unique" UNIQUE("referral_code"),
	CONSTRAINT "early_access_requests_email_lowercase_check" CHECK ("early_access_requests"."email" = lower("early_access_requests"."email"))
);
--> statement-breakpoint
CREATE TABLE "early_access_settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"referral_url_template" text,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "early_access_settings_single_row_check" CHECK ("early_access_settings"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "rate_limit_counters" (
	"key" text PRIMARY KEY NOT NULL,
	"window_started_at" timestamp with time zone NOT NULL,
	"hits" integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX "contact_messages_created_at_idx" ON "contact_messages" USING btree ("created_at");