#!/usr/bin/env bash
# Build the static frontend and publish it to the gh-pages branch (GitHub Pages).
#
# Usage:
#   bash scripts/deploy-gh-pages.sh [remote]      # remote defaults to "origin"
#
# Requires: git push access to the repository on this machine, npm, node >= 22.
# The site: https://<user>.github.io/discordreforge/
# (This is the manual equivalent of .github/workflows/deploy-pages.yml — use
#  that workflow instead once the token/account has the "workflows" scope.)
set -euo pipefail
cd "$(dirname "$0")/.."

REMOTE="${1:-origin}"
BASE_PATH="${BASE_PATH:-/discordreforge/}"

command -v npx >/dev/null || { echo "node/npx not found"; exit 1; }
[ -d node_modules ] || npm install --no-audit --no-fund

rm -rf dist
VITE_BASE="$BASE_PATH" npx vite build

cd dist
git init -q -b gh-pages
git add -A
git -c user.name="${GIT_AUTHOR_NAME:-reforge-deploy}" \
    -c user.email="${GIT_AUTHOR_EMAIL:-deploy@local}" \
    commit -q -m "Deploy frontend $(date -u '+%Y-%m-%dT%H:%M:%SZ')" \
  || echo "No changes to deploy."
git push -f "$REMOTE" HEAD:gh-pages

echo "✓ Deployed to gh-pages. GitHub Pages rebuilds in ~1 minute."
