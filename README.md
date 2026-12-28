<p align="center">
  <a href="https://pilo.sh">
    <img src=".github/assets/hero.svg" alt="Pilo, the open-source backend for SaaS products" width="100%">
  </a>
</p>

<p align="center">
  <a href="https://pilo.sh/docs"><strong>Documentation</strong></a> ·
  <a href="https://pilo.sh/docs/get-started/quickstart">Quickstart</a> ·
  <a href="https://pilo.sh/docs/api-reference/introduction">API reference</a> ·
  <a href="https://github.com/pilo-sh/pilo/releases">Releases</a>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-0a0a0a" alt="License: AGPL-3.0"></a>
  <a href="https://github.com/pilo-sh/pilo/releases"><img src="https://img.shields.io/github/v/release/pilo-sh/pilo?color=0a0a0a" alt="Latest release"></a>
  <a href="https://www.npmjs.com/package/@pilo-sh/sdk"><img src="https://img.shields.io/npm/v/@pilo-sh/sdk?label=sdk&color=0a0a0a" alt="TypeScript SDK"></a>
</p>

# Pilo

Pilo is the backend every SaaS ends up building: accounts and sessions, organizations and their members, a product catalog, billing through Stripe, usage and credits, signed webhooks and transactional emails. It comes with an admin console to run all of it, and ships as **one container image** you run next to PostgreSQL.

Your application keeps its own backend and its own product logic. That backend calls Pilo's API with an API key, and your team runs the instance from the console.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/console-dark.png">
  <img src=".github/assets/console-light.png" alt="The Pilo console: MRR, revenue and subscriptions on the overview">
</picture>

## Features

- **[Accounts](https://pilo.sh/docs/features/accounts)**: sign-up with email verification, password and OAuth sign-in, sessions, two-factor authentication.
- **[Organizations](https://pilo.sh/docs/features/organizations)**: members, roles and permissions, invitations and projects.
- **[Catalog](https://pilo.sh/docs/features/catalog)**: products, prices, markets, entitlements and allocations.
- **[Billing](https://pilo.sh/docs/features/billing)**: Stripe checkout, subscriptions, credit packs, customer portal, trials, discounts and tax.
- **[Usage and credits](https://pilo.sh/docs/features/usage-and-credits)**: meters, usage events, credit reservations, settlement and a ledger.
- **[Webhooks](https://pilo.sh/docs/features/webhooks)**: signed events sent to the endpoints your admins register.
- **[Emails](https://pilo.sh/docs/features/emails)**: transactional emails through your own SMTP server, with editable templates.
- **[Early access and contact](https://pilo.sh/docs/features/early-access-and-contact)**: a waiting list with invitations, and a contact form.
- **[Admin console](https://pilo.sh/docs/features/console)**: revenue analytics, customers, sales, products, settings and an audit log.

## Quickstart

Run an instance with Docker Compose: PostgreSQL, the migration job, the API with the console, and the worker. The [quickstart](https://pilo.sh/docs/get-started/quickstart) gives the complete Compose file; once it runs:

```bash
docker compose up -d
docker compose logs api   # open the one-time setup link to create the owner
```

Then create an API key in the console and call the API from your backend:

```bash
curl http://localhost:3000/v1/catalog/products -H "Authorization: Bearer sk_..."
```

## How it works

```text
your backend ───► Pilo API (/v1, API key) ─────────┐
your team ──────► Pilo console (/console) ─────────┼──► PostgreSQL
Pilo worker ────► emails, signed webhooks ─────────┘
                  to the endpoints you register
```

- **One instance serves one application.** The image holds the API, the worker, the migration job and the console. PostgreSQL is the only dependency: background jobs run on it too.
- **Two APIs.** The runtime API (`/v1`) serves your backend with an API key. The admin API (`/v1/admin`) serves the console and admin API keys.
- **Pilo never reaches into your systems.** It sends signed events to the endpoints you register, and your backend reacts.

Read more in [How it works](https://pilo.sh/docs/get-started/how-it-works) and [Self-hosting](https://pilo.sh/docs/self-hosting/overview).

## SDKs

| Language   | Package                                                            | Install                                                     |
| ---------- | ------------------------------------------------------------------ | ----------------------------------------------------------- |
| TypeScript | [`@pilo-sh/sdk`](https://www.npmjs.com/package/@pilo-sh/sdk)       | `npm install @pilo-sh/sdk`                                  |
| Go         | [`github.com/pilo-sh/pilo-go`](https://github.com/pilo-sh/pilo-go) | `go get github.com/pilo-sh/pilo-go@latest`                  |
| MCP server | [`sdks/mcp`](sdks/mcp)                                             | [Build from this repository](https://pilo.sh/docs/sdks/mcp) |

The SDKs are generated from the API's OpenAPI contract (`apps/api/openapi.json`) and published with each release, under the MIT license.

## Repository

```text
apps/api          the API, which also serves the console
apps/console      the admin console (React)
apps/worker       background jobs: emails, webhooks, billing events
apps/docs         the public documentation (Mintlify)
libs/domains/*    business domains: identity, organizations, catalog, billing, usage…
libs/shared/*     shared packages, including the design system (@pilo/ui)
sdks/             TypeScript, Go and MCP
tools/            the migration runner and the architecture checks
docs/             contributor documentation: architecture, conventions, decisions (ADR)
```

A NestJS modular monolith on PostgreSQL. To work on Pilo itself, start with [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) and [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Community and support

- **Questions and bugs**: [GitHub issues](https://github.com/pilo-sh/pilo/issues).
- **Contributing**: read [`CONTRIBUTING.md`](CONTRIBUTING.md). Contributions are accepted under the [Contributor License Agreement](CLA.md).
- **Security**: report vulnerabilities privately, as described in [`SECURITY.md`](SECURITY.md).
- **Code of conduct**: [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md).
- **Contact**: [hello@pilo.sh](mailto:hello@pilo.sh).

## License

Pilo is licensed under the [GNU Affero General Public License v3.0](LICENSE) (`AGPL-3.0-only`). The SDKs under `sdks/` are licensed under MIT.
