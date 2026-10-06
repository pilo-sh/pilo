# Platform: one immutable image for the `platform` component (docs/DEPLOY.md → Release
# pipeline), run as the `api` and `worker` processes and as the one-shot `migration` job.
# Contains no secret and no instance configuration: everything is injected at runtime.

FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN corepack enable
COPY . .
# --ignore-scripts: no git hooks in an image, and no install script is needed to run.
RUN pnpm install --frozen-lockfile --ignore-scripts \
  && pnpm nx run-many -t build -p api worker migrate \
  # Runtime dependencies of the api, the worker and the migration job only: no provider
  # adapter and no provider SDK (ADR-010), then nothing that does not run.
  && find . -name node_modules -type d -prune -exec rm -rf {} + \
  && pnpm install --frozen-lockfile --ignore-scripts --prod --offline \
    --filter-prod @pilo-platform/api... --filter-prod @pilo-platform/worker... \
    --filter-prod @pilo-platform/migrate... \
  && rm -rf apps/billing-stripe \
  && find apps libs tools -type d \( -name src -o -name coverage \) -prune -exec rm -rf {} + \
  && rm -rf .nx docs .github .husky scripts apps/api/openapi.json

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app /app
USER node
# The API listens on PORT (default 3000); worker and migration override the command.
EXPOSE 3000
CMD ["node", "apps/api/dist/main.js"]
