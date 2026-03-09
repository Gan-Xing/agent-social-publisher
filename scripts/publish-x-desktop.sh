#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DISPLAY_VALUE="${ASP_X_DESKTOP_DISPLAY:-:1}"

cd "$ROOT_DIR"

export DISPLAY="$DISPLAY_VALUE"
export ASP_BROWSER_HEADLESS=false

pnpm publish:x -- "$@"
