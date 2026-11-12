#!/usr/bin/env sh
# Copies the console theme (theme/console/css, generated from theme/console.intent.json by
# @sample-app/tokens) over Trame's default theme files.
set -eu
cd "$(dirname "$0")/.."
for f in tokens theme-light theme-dark theme-moods type controls motion nav; do
  cp "theme/console/css/$f.css" "app/components/trame/styles/$f.css"
done
echo "theme: console applied"
