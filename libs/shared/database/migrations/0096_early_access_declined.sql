-- When an admin declined an early-access request (#522). Additive and nullable: the previous
-- release neither reads nor writes it.
ALTER TABLE "early_access_requests" ADD COLUMN "declined_at" timestamp with time zone;