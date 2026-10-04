CREATE TABLE "contact_settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"notification_recipients" text[] NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "contact_settings_single_row_check" CHECK ("contact_settings"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "email_settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"smtp_host" text NOT NULL,
	"smtp_port" integer NOT NULL,
	"smtp_secure" boolean NOT NULL,
	"smtp_username" text,
	"smtp_password_encrypted" text,
	"from_address" text NOT NULL,
	"from_name" text,
	"default_locale" text NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "email_settings_single_row_check" CHECK ("email_settings"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "email_templates" (
	"type" text NOT NULL,
	"locale" text NOT NULL,
	"subject" text NOT NULL,
	"text_body" text NOT NULL,
	"html_body" text NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "email_templates_pkey" PRIMARY KEY("type","locale")
);
