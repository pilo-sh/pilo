# Platform: one immutable image for the `platform` component (docs/DEPLOY.md → Release
# pipeline), run as the `api` and `worker` processes and as the one-shot `migration` job. The api
# also serves the admin console's static files (apps/console).
# Contains no secret and no instance configuration: everything is injected at runtime.

FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN corepack enable
COPY . .
# --ignore-scripts: no git hooks in an image, and no install script is needed to run.
# The console's design system is a private npm scope (@shadcnstack): its read token comes as a
# BuildKit secret, written for the install and removed in the same step, so no layer keeps it.
RUN --mount=type=secret,id=npm_token \
  echo "//registry.npmjs.org/:_authToken=$(cat /run/secrets/npm_token)" > /root/.npmrc \
  && pnpm install --frozen-lockfile --ignore-scripts \
  && rm /root/.npmrc \
  && pnpm nx run-many -t build -p api worker migrate console \
  # Runtime dependencies of the api, the worker and the migration job only: no provider
  # adapter and no provider SDK (ADR-010), then nothing that does not run.
  && find . -name node_modules -type d -prune -exec rm -rf {} + \
  && pnpm install --frozen-lockfile --ignore-scripts --prod --offline \
    --filter-prod @pilo/api... --filter-prod @pilo/worker... \
    --filter-prod @pilo/migrate... \
  && rm -rf libs/shared/testing \
  # The console is only its static output: no source, no server bundle, no dependency.
  && find apps/console -mindepth 1 -maxdepth 1 ! -name .output -exec rm -rf {} + \
  && find apps/console/.output -mindepth 1 -maxdepth 1 ! -name public -exec rm -rf {} + \
  && find apps libs tools -type d \( -name src -o -name coverage \) -prune -exec rm -rf {} + \
  && rm -rf .nx docs .github .husky scripts sdks apps/api/openapi.json

FROM node:22-bookworm-slim AS runtime
# The base system's security fixes, and no package manager at runtime (the image only runs node):
# npm, corepack and yarn and their dependencies are removed (#69, docs/DEPLOY.md → Supply chain).
RUN apt-get update \
  && apt-get upgrade -y --no-install-recommends \
  && rm -rf /var/lib/apt/lists/* \
  && rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx \
    /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg /opt/yarn-*
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app /app
USER node
# The API listens on PORT (default 3000); worker and migration override the command.
EXPOSE 3000
CMD ["node", "apps/api/dist/main.js"]
