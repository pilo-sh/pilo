-- Session tokens are stored hashed (ADR-013 § 9): existing sessions are hashed in place, in the
-- format of the identity domain's storedSessionToken (`sha256:` + hex), so they stay valid.
UPDATE "auth_sessions"
SET "token" = 'sha256:' || encode(sha256(convert_to("token", 'UTF8')), 'hex')
WHERE "token" NOT LIKE 'sha256:%';
