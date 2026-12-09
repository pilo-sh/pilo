CREATE TABLE "instance_mode" (
	"singleton" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"mode" text NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "instance_mode_singleton" CHECK ("instance_mode"."singleton"),
	CONSTRAINT "instance_mode_known" CHECK ("instance_mode"."mode" in ('self-hosted', 'operated'))
);
