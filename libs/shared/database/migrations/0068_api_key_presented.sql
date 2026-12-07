-- A runtime caller's API key is found by the hash of the secret it presents, whatever its
-- application, to tell which application the request acts for (#324). Read only.
CREATE POLICY "api_keys_presented" ON "api_keys" AS PERMISSIVE FOR SELECT TO public USING ("api_keys"."hash" = current_setting('app.token_hash', true));