-- The operator API replaces the SQL functions reserved for the cloud operator (#381, ADR-022 § 5):
-- /v1/operator/… does what they did, in application code, behind the operator key. The schema held
-- nothing else (new_id, record, check_admin and the six functions of 0071 to 0074), and nothing
-- outside it depends on it. Dropping it also withdraws whatever an operator's infrastructure had
-- granted on it to its own role; that role itself belongs to the host, which deletes it.
DROP SCHEMA IF EXISTS "cloud" CASCADE;
