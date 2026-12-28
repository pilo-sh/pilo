# Contributing to Pilo

Thanks for your interest in Pilo. Bug reports, fixes, documentation and ideas are all welcome.

## Before you start

- **Search first**: an issue or discussion may already cover your bug or idea.
- **Bugs**: open an issue with the steps to reproduce, what you expected and what happened, and your Pilo version.
- **Features**: open an issue to discuss it before writing code. Pilo stays generic: a feature must make sense for any application built on it, not for one product (see [`docs/DOMAIN_RULES.md`](docs/DOMAIN_RULES.md)).
- **Security issues**: never in a public issue. See [`SECURITY.md`](SECURITY.md).

## Development setup

Requirements, installation, local database and the processes to run are in [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md). The architecture and its boundaries are in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md); read it before changing a domain.

## Pull requests

1. Every change starts from an issue; reference it in your commits and pull request.
2. Branch from `main`; one topic per pull request.
3. Commits follow [Conventional Commits](https://www.conventionalcommits.org) with a scope from `commitlint.config.mjs`, for example `fix(billing): …`; the commit hook checks them.
4. Before pushing, run the checks:

   ```sh
   pnpm typecheck
   pnpm lint
   pnpm format:check
   pnpm test:unit
   ```

   Integration tests (`pnpm test:integration`) need Docker and also run in CI.

5. A schema change comes with a versioned migration that stays backward compatible (`pnpm db:generate --name <name>`).
6. An HTTP contract change regenerates the OpenAPI file and the SDKs (`pnpm nx openapi api`, `pnpm sdks:generate`) and the documentation's API reference (`pnpm docs:openapi`).
7. Add or update tests for what you change.

The full workflow and conventions are in [`docs/CONTRIBUTING.md`](docs/CONTRIBUTING.md), [`docs/TESTING.md`](docs/TESTING.md) and [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md).

## License and Contributor License Agreement

Pilo is licensed under the [GNU AGPL v3](LICENSE) (`AGPL-3.0-only`); the SDKs under `sdks/` are MIT.

Before your first pull request can be merged, you sign the [Contributor License Agreement](CLA.md): the CLA check on the pull request asks you to post one comment, and that covers all your later contributions. You keep the copyright of your work; the agreement lets Plurency, which maintains Pilo, distribute it under the project's licenses, including in its hosted offer and under a commercial license.

Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).
