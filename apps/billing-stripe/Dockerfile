# billing-stripe: the Stripe adapter component (ADR-010), one immutable image deployed by Pilo
# Control next to a Platform instance. Contains the adapter, the protocol and the Stripe SDK only:
# no Platform code, no database driver, no secret.

FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN corepack enable
COPY . .
# --ignore-scripts: no git hooks in an image, and no install script is needed to run.
RUN pnpm install --frozen-lockfile --ignore-scripts \
  && pnpm nx build billing-stripe \
  && find . -name node_modules -type d -prune -exec rm -rf {} + \
  && pnpm install --frozen-lockfile --ignore-scripts --prod --offline \
    --filter-prod @pilo-platform/billing-stripe... \
  && mkdir /out \
  && cp -a package.json pnpm-workspace.yaml node_modules /out/ \
  && mkdir -p /out/apps /out/libs/shared \
  && cp -a apps/billing-stripe /out/apps/ \
  && cp -a libs/shared/billing-provider-protocol libs/shared/redaction \
    libs/shared/workload-tls /out/libs/shared/ \
  && find /out/apps /out/libs -type d \( -name src -o -name coverage \) -prune -exec rm -rf {} + \
  && rm -f /out/apps/billing-stripe/Dockerfile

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
COPY --from=build --chown=node:node /out /app
USER node
EXPOSE 8080
CMD ["node", "apps/billing-stripe/dist/main.js"]
