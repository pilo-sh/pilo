#!/usr/bin/env bash
# Copies Trame registry items into the console, where Nuxt 4 expects them, then reapplies the
# console theme (every install of `base` rewrites Trame's theme files).
#   pnpm --filter @pilo-platform/console ui:add page-heading-with-actions
# Blocks need TRAME_KEY (the repository's .env, never committed); components and base do not.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f ../../.env ] && { set -a; . ../../.env; set +a; }
pnpm dlx shadcn-vue@latest add "${@/#/@trame/}" --yes
if [ -d components/trame ]; then
  mkdir -p app/components/trame
  cp -R components/trame/. app/components/trame/
  rm -rf components
fi
sh scripts/theme-apply.sh
