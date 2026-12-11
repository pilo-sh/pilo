# @pilo-sh/mcp — the MCP server of a Pilo application

A local [Model Context Protocol](https://modelcontextprotocol.io) server (stdio) that lets a coding assistant (Claude Code, Claude Desktop, any MCP client) **read**, and on explicit request **manage**, one Pilo application through the admin API: catalog, prices and their publication to the payment provider, tax handling, organizations and accounts, subscriptions and sales, webhook endpoints and deliveries, API key metadata.

> **Status: not published, and not usable in production yet.** There is no admin credential a developer can safely give it today (see [Credential](#credential)). The server is built, tested and kept in step with the contract so that it is ready the day the core has one. Nothing here publishes it.

- Read-only by default: the write tools are not even offered unless `PILO_MCP_ALLOW_WRITES=true`.
- Configured by environment variables only; writes nothing to disk.
- Talks to `PILO_API_URL` only, over HTTPS (plain HTTP to `localhost` only), never follows a redirect.
- Calls a curated list of admin operations through a client generated from `apps/api/openapi.json`, for the admin audience only. It can never reach the operator API, a route about the instance as a whole (setup, admins, sign-in, passwords), API key creation or revocation, account deletion or impersonation.

## Credential

The server sends one bearer credential to the admin API, from `PILO_ADMIN_TOKEN`: the contract's `admin-token` scheme. What an instance accepts there **today**:

| Credential                                         | What it is                                                           | Usable here?                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Delegated admin token (JWT, ADR-013)               | short-lived token minted by the issuer of the release's trust policy | **No.** That issuer was withdrawn with ADR-015 § 5 and does not exist: nobody can obtain one.                                                                                                                                                                                                                                                                                                                |
| `ADMIN_SECRET` (transitional)                      | one static secret per instance, set by whoever deploys it            | **Not recommended.** It holds every admin scope (managing admins, delegating any runtime scope to new API keys included), acts on the instance's default application only, cannot be revoked without a redeploy, is attributed to nobody in the audit, and is due for removal. Putting it in an assistant's configuration hands the whole instance to anything that reads that file or steers the assistant. |
| Console session (`__Host-platform-console` cookie) | an admin's browser session, with CSRF                                | **No.** A browser credential: never copy it out of a browser.                                                                                                                                                                                                                                                                                                                                                |
| Operator key, runtime API key (`sk_…`)             | other audiences                                                      | **No.** Refused by the admin API by design.                                                                                                                                                                                                                                                                                                                                                                  |

On a **cloud (operated) instance**, a developer has no bearer admin credential at all: they sign in to the console only.

The only acceptable use today is a **disposable local instance** you run yourself for development (`PILO_API_URL=http://localhost:3000`), with a throwaway `ADMIN_SECRET` that no real instance shares.

### What is missing in the core

A per-application admin API key, which this server is designed for. It is **not planned or promised** here; it needs an architectural decision, since ADR-015 § 4 says the admin API has no admin API keys in version 1. What it would need to be safe for this use:

- created in the console by an owner of **one application**, for that application only (self-hosted and cloud alike), shown once, stored as a hash, with a visible prefix, `lastUsedAt`, an optional expiry, and revocable alone;
- holding an **explicit subset of admin scopes**, never more than its creator's role, read-only scopes by default (ADR-013 § 4 vocabulary: `admin.catalog.read`, `admin.billing.configure`…);
- accepted as `Authorization: Bearer` on the admin audience only; never on the console's session routes, the instance-level routes (ADR-022 § 8), the operator or the runtime API;
- unable to manage admins or memberships, and unable to create API keys (or only within its own delegation scopes, ADR-013 § 4);
- recorded in the security audit as its own credential kind (key id, application, scope used), like `admin_session` and `admin_token` today;
- listed and revoked in the console next to the runtime API keys.

## Tools

Every tool's description names the admin scope(s) it needs, and says so when its result holds personal data. Lists are paginated (`limit` 1–100, default 25; `cursor` = the previous `nextCursor`), or bounded by `limit` for the small lists the admin API answers whole.

| Tool                             | Kind                 | Admin route(s)                                                                                                                                                | Scope                                                                                                                        |
| -------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `pilo_application_overview`      | read                 | `GET /v1/admin/billing/provider`, `GET /v1/admin/billing/tax`, `GET /v1/admin/catalog/products`, `GET /v1/admin/webhooks/endpoints`, `GET /v1/admin/api-keys` | `admin.billing.read`, `admin.catalog.read`, `admin.webhooks.read`, `admin.api-keys.read` (a section it may not read says so) |
| `pilo_list_catalog_products`     | read                 | `GET /v1/admin/catalog/products`                                                                                                                              | `admin.catalog.read`                                                                                                         |
| `pilo_get_catalog_product`       | read                 | `GET /v1/admin/catalog/products/{key}`                                                                                                                        | `admin.catalog.read`                                                                                                         |
| `pilo_get_billing_status`        | read                 | `GET /v1/admin/billing/provider`, `GET /v1/admin/billing/tax`, `GET /v1/admin/billing/prices`                                                                 | `admin.billing.read`                                                                                                         |
| `pilo_search_organizations`      | read, personal data  | `GET /v1/admin/organizations`                                                                                                                                 | `admin.organizations.read`                                                                                                   |
| `pilo_get_organization`          | read, personal data  | `GET /v1/admin/organizations/{id}`                                                                                                                            | `admin.organizations.read`                                                                                                   |
| `pilo_list_organization_members` | read, personal data  | `GET /v1/admin/organizations/{id}/members`                                                                                                                    | `admin.organizations.read`                                                                                                   |
| `pilo_search_accounts`           | read, personal data  | `GET /v1/admin/accounts`                                                                                                                                      | `admin.identity.read`                                                                                                        |
| `pilo_list_subscriptions`        | read, personal data  | `GET /v1/admin/sales/subscriptions`                                                                                                                           | `admin.subscriptions.read`                                                                                                   |
| `pilo_list_purchases`            | read, personal data  | `GET /v1/admin/sales/purchases`                                                                                                                               | `admin.subscriptions.read`                                                                                                   |
| `pilo_get_revenue_summary`       | read                 | `GET /v1/admin/analytics`                                                                                                                                     | `admin.billing.read`                                                                                                         |
| `pilo_list_webhook_endpoints`    | read                 | `GET /v1/admin/webhooks/endpoints`                                                                                                                            | `admin.webhooks.read`                                                                                                        |
| `pilo_list_webhook_deliveries`   | read                 | `GET /v1/admin/webhooks/endpoints/{id}/deliveries`                                                                                                            | `admin.webhooks.read`                                                                                                        |
| `pilo_get_webhook_delivery`      | read                 | `GET /v1/admin/webhooks/deliveries/{id}`                                                                                                                      | `admin.webhooks.read`                                                                                                        |
| `pilo_list_api_keys`             | read (metadata only) | `GET /v1/admin/api-keys`                                                                                                                                      | `admin.api-keys.read`                                                                                                        |
| `pilo_create_catalog_product`    | write                | `POST /v1/admin/catalog/products`                                                                                                                             | `admin.catalog.write`                                                                                                        |
| `pilo_update_catalog_product`    | write                | `PATCH /v1/admin/catalog/products/{key}`                                                                                                                      | `admin.catalog.write`                                                                                                        |
| `pilo_add_catalog_price`         | write                | `POST /v1/admin/catalog/products/{key}/prices`                                                                                                                | `admin.catalog.write`                                                                                                        |
| `pilo_set_catalog_price_active`  | write                | `PATCH /v1/admin/catalog/prices/{id}`                                                                                                                         | `admin.catalog.write`                                                                                                        |
| `pilo_publish_prices`            | write                | `POST /v1/admin/billing/prices/{catalogPriceId}/publish`, `POST /v1/admin/billing/prices/publish`                                                             | `admin.billing.configure`                                                                                                    |
| `pilo_set_tax_handling`          | write                | `PUT /v1/admin/billing/tax`                                                                                                                                   | `admin.billing.configure`                                                                                                    |
| `pilo_create_webhook_endpoint`   | write                | `POST /v1/admin/webhooks/endpoints`                                                                                                                           | `admin.webhooks.manage`                                                                                                      |
| `pilo_resend_webhook_delivery`   | write                | `POST /v1/admin/webhooks/deliveries/{id}/resend`                                                                                                              | `admin.webhooks.manage`                                                                                                      |

Not offered, on purpose: creating or revoking API keys, deleting anything in bulk, deleting an application, products or endpoints, managing admins or memberships, deleting, suspending or signing in as an account, configuring the payment provider's secret, refunds. The audit log is not offered either: the admin API has no route to read it yet.

**Webhook signing secrets.** `pilo_create_webhook_endpoint` drops the endpoint's signing secret from its result: a secret in a tool result enters the conversation, the client's history and possibly a model provider's logs. The person rotates the endpoint's secret in the console (Webhooks), which shows the new secret once, and puts it in their backend's environment.

**Annotations** (MCP tool hints, which clients may use to ask for confirmation; never a security boundary): read tools are `readOnlyHint: true`; writes are `readOnlyHint: false`, with `destructiveHint` true for the ones that withdraw or replace something (update a product, withdraw a price, set tax handling), `idempotentHint` true for the ones that may be repeated safely, and `openWorldHint` true when the payment provider or an external endpoint is involved.

**Errors** come back as one line: the route, Pilo's code, the HTTP status, Pilo's message, and the request id (`Pilo refused GET /v1/admin/organizations: INSUFFICIENT_SCOPE (HTTP 403): Missing scope. The credential lacks the scope admin.organizations.read. Request id: req_…`).

## Configuration

| Variable                |          |                                                              |
| ----------------------- | -------- | ------------------------------------------------------------ |
| `PILO_API_URL`          | required | the instance's API origin; HTTPS, or `http://localhost`      |
| `PILO_ADMIN_TOKEN`      | required | the admin credential (above)                                 |
| `PILO_MCP_ALLOW_WRITES` | optional | `true` offers the write tools; anything else leaves them out |

Build it from this repository (it is not on npm): `pnpm install && pnpm nx build mcp`, then point the client at `sdks/mcp/dist/main.js` (Node 20+).

**Claude Code** — keep the credential out of files you commit: register the server for your user, or reference variables of your shell in a project's `.mcp.json`.

```bash
claude mcp add --transport stdio --scope user pilo \
  --env PILO_API_URL=http://localhost:3000 \
  --env PILO_ADMIN_TOKEN="$PILO_ADMIN_TOKEN" \
  -- node /absolute/path/to/sdks/mcp/dist/main.js
```

```json
{
  "mcpServers": {
    "pilo": {
      "command": "node",
      "args": ["/absolute/path/to/sdks/mcp/dist/main.js"],
      "env": {
        "PILO_API_URL": "${PILO_API_URL}",
        "PILO_ADMIN_TOKEN": "${PILO_ADMIN_TOKEN}"
      }
    }
  }
}
```

**Claude Desktop** — `claude_desktop_config.json` (the value is stored there in clear: keep that file private):

```json
{
  "mcpServers": {
    "pilo": {
      "command": "node",
      "args": ["/absolute/path/to/sdks/mcp/dist/main.js"],
      "env": {
        "PILO_API_URL": "http://localhost:3000",
        "PILO_ADMIN_TOKEN": "<your admin credential>"
      }
    }
  }
}
```

Add `"PILO_MCP_ALLOW_WRITES": "true"` only for a session where you want the assistant to change the application, and remove it after.

## Security notes

- **The credential** is read from the environment once, sent only in the `Authorization` header to `PILO_API_URL`, and never written to a log, a tool result, an error or a file: every text leaving the server is also scrubbed of it as a last barrier. The server's own messages go to stderr (stdout is the protocol) and name the origin and the write mode only.
- **Writes are opt-in twice**: off unless `PILO_MCP_ALLOW_WRITES=true`, and then bounded by the credential's own scopes. Every write takes explicit ids; nothing deletes in bulk.
- **Tool results are untrusted data.** Organization names, product descriptions, webhook URLs, delivery bodies are written by the application's users or admins: text in them can try to steer the assistant (prompt injection). The tool descriptions say so; keep a human in the loop for writes, and keep writes off when you only need to read.
- **Personal data**: the organization, account and sales tools return email addresses and names. Use them for the task at hand; do not paste them elsewhere.
- **Inputs are bounded** (identifiers are short tokens, lists 1–100 items, free texts short), and every identifier is encoded into its own path segment: no input can reach another route or host.
- **Transport**: HTTPS only (plain HTTP to `localhost` only), no credentials, query or fragment in `PILO_API_URL`, redirects refused (the credential would follow them), 30-second timeout.

## Development

```bash
pnpm sdks:generate                 # regenerates the admin client (src/generated) with the SDKs
pnpm nx typecheck mcp && pnpm nx build mcp
pnpm vitest run --project unit sdks/mcp
```

The generated admin client (`src/generated/`) is committed; CI regenerates it and fails on any difference, like the SDKs (`docs/SDK.md` → Generation).
