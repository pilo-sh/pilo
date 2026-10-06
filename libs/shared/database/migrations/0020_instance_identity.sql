CREATE TABLE "instance_identity" (
	"singleton" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"instance_id" text NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "instance_identity_singleton" CHECK ("instance_identity"."singleton")
);
