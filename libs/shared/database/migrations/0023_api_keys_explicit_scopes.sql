-- A key holds only its explicit scopes (#83, ADR-013 § 8): no default scope list, no "every
-- scope" flag. Platform was deployed nowhere; a local key left without scopes holds nothing.
ALTER TABLE "api_keys" ALTER COLUMN "scopes" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "api_keys" DROP COLUMN "all_scopes";