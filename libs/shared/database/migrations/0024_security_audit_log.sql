CREATE TABLE "security_audit_events" (
	"id" text PRIMARY KEY NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"event" text NOT NULL,
	"action" text NOT NULL,
	"resource" text,
	"result" text NOT NULL,
	"status" integer NOT NULL,
	"request_id" text,
	"credential" text,
	"issuer" text,
	"subject" text,
	"client_id" text,
	"actor" text,
	"audience" text,
	"token_id" text,
	"required_scope" text,
	"details" jsonb NOT NULL
);
--> statement-breakpoint
CREATE INDEX "security_audit_events_occurred_at_idx" ON "security_audit_events" USING btree ("occurred_at");--> statement-breakpoint
-- Append only (ADR-013 § 10): a recorded event is never changed nor deleted by the application.
CREATE FUNCTION "security_audit_events_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'security_audit_events is append only';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "security_audit_events_append_only"
  BEFORE UPDATE OR DELETE ON "security_audit_events"
  FOR EACH ROW EXECUTE FUNCTION "security_audit_events_append_only"();
