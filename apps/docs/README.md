# Pilo documentation

The public documentation, published with [Mintlify](https://mintlify.com) at https://pilo.sh/docs.

- Pages are MDX files; the navigation is `docs.json`.
- The API reference is generated from `api-reference/openapi.json`, a copy of the API's contract (`apps/api/openapi.json`) without the operator API. After `pnpm nx openapi api`, run `pnpm docs:openapi`; CI fails when the copy is out of date.
- Preview locally: `npx mint dev` in this folder. Check links: `npx mint broken-links`.

Contributor documentation (architecture, conventions, decisions) stays in `docs/` at the root of the repository.
