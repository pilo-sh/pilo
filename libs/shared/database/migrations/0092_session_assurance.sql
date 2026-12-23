-- How a session was opened, and session lifetimes per application (ADR-028 §§ 3, 5). Additive:
-- the previous release ignores the columns, and a session it opens reads as « unknown ».
ALTER TABLE "auth_sessions" ADD COLUMN "authenticated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "auth_sessions" ADD COLUMN "authentication_methods" text;--> statement-breakpoint
ALTER TABLE "auth_sessions" ADD COLUMN "two_factor_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "identity_settings" ADD COLUMN "session_idle_days" smallint DEFAULT 30 NOT NULL;--> statement-breakpoint
ALTER TABLE "identity_settings" ADD COLUMN "session_max_days" smallint;--> statement-breakpoint
ALTER TABLE "identity_settings" ADD COLUMN "session_extend_after_hours" smallint DEFAULT 24 NOT NULL;
