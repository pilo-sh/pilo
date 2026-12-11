# Pilo — Developer tooling for coding assistants

Issue #439: a developer integrates and runs a Pilo application with a coding assistant and a terminal. Three parts, in this order:

```text
sdks/skills/   skills for coding assistants: how to integrate Pilo with the SDKs     (this document)
sdks/mcp/      @pilo-sh/mcp, an MCP server: read and manage one application            (this document)
               a CLI: the same surface from a terminal and CI                          (later, #439)
```

All of it stays generic (CLAUDE.md rule 13): no application's own concept, value or integration.

## Skills (`sdks/skills`)

Agent Skills ([format](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/overview)): one folder per skill with a `SKILL.md` (YAML frontmatter `name` and `description`, Markdown instructions under 500 lines) and, where useful, one reference file linked from it.

| Skill | Teaches |
| --- | --- |
| `pilo-authentication` | sign-up with an emailed code, sign-in, sessions kept in the application's own cookie, `x-client-ip`, password reset, OAuth, the two-factor second step, account routes, error codes |
| `pilo-organizations` | organizations, members, roles, invitations, the read-only directory (`organizations.read`), pagination |
| `pilo-billing` | catalog, checkout, entitlements, subscriptions, portal, credits and usage; admin configuration (provider, publishing the catalog, tax) versus runtime calls |
| `pilo-webhooks` | verifying Pilo's signature (Standard Webhooks), idempotency, the events, retries |

They are written from `docs/SDK.md` and the OpenAPI contract, for the published SDKs (`@pilo-sh/sdk`, `github.com/pilo-sh/pilo-go`), and live next to them so that a change of the SDKs and of the skills is one change.

**Checked in CI.** `tools/architecture/src/skills.spec.ts`, part of `pnpm test:unit`, reads the skills and fails when one names something that does not exist:

- a TypeScript call `pilo.<resource>.<method>(` that is not an `operationId` of the runtime API;
- a Go call `client.<Service>.<Method>(` that the Go SDK does not declare, a `pilo.<Identifier>` it does not declare, or a field of a `pilo.<Struct>{…}` literal the struct does not have;
- a name imported from `@pilo-sh/sdk` that the package does not export;
- a route (`POST /v1/…`) that is not in the contract;
- a header (`x-…`, `webhook-…`, `Idempotency-Key`) that Pilo neither reads nor sends;
- an error code an example branches on (`isPiloError(error, '…')`, `error.code === '…'`, `apiErr.Code == "…"`) that no runtime operation declares, or any capitalized code or value in backticks that the contract does not contain;
- the Agent Skills format (name, description length, no XML, body length, links to existing files one level deep), and examples carrying anything that looks like a secret.

How an assistant installs them: copy a skill's folder into the project's `.claude/skills/` (Claude Code) or upload it where the client takes skills. They are not mirrored or published yet (below).

## MCP server (`sdks/mcp`)

`@pilo-sh/mcp`: a local stdio server, TypeScript, on the official MCP SDK (`@modelcontextprotocol/server` 2.x). It calls the **admin API** of one application through a client generated from `apps/api/openapi.json` for the admin audience only (`sdks/scripts/lib/admin-contract.mjs`, run by `pnpm sdks:generate` and checked by the CI's generation step); the public SDKs stay runtime-only. Its tools, scopes, configuration and security notes are in [`sdks/mcp/README.md`](../sdks/mcp/README.md).

**It authenticates with an admin API key** (`pak_…`, ADR-024): created from the console by an owner or admin of one application, for that application only, holding an explicit subset of admin scopes (read-only by default) bounded by its creator's role at each request, revocable alone, and recorded in the audit log as its own actor. It never manages admins, admin keys or runtime keys, nor anything about the instance as a whole. It works the same on a self-hosted and a cloud (operated) instance, so the server is no longer limited to a local instance; never give it `ADMIN_SECRET`. How to create one is in the README (*Credential*). A CLI calling the admin API takes the same key.

## Publication

Not done, and only on the owner's decision. `.github/workflows/sdk-publish.yml` mirrors `sdks/go` and `sdks/typescript` and publishes `@pilo-sh/sdk`; the skills and the MCP server are outside it. Publishing them would need:

- **MCP server**: an npm package `@pilo-sh/mcp` (the manifest's `private` removed and its version set to the release's, as the workflow does for the SDK; `bin` `pilo-mcp`, so `npx -y @pilo-sh/mcp` works), a step in the workflow with the same publish token, and optionally a source mirror (a new public repository and deploy key). Its runtime dependencies are `@modelcontextprotocol/server` and `zod`.
- **Skills**: a mirror target (a public `skills` repository, or a `skills/` folder in an existing mirror) written by the same workflow, and optionally a plugin manifest for clients that install skills from a repository.
- The core credential they need exists (admin API keys, ADR-024); publishing stays the owner's decision.
