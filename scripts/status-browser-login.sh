#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PLATFORM="${ASP_LOGIN_PLATFORM:-x}"
ACCOUNT_KEY="${ASP_LOGIN_ACCOUNT_KEY:-main}"
PROFILE_ID="${ASP_LOGIN_PROFILE_ID:-${PLATFORM}-${ACCOUNT_KEY}}"
SESSION_DIR="$ROOT_DIR/runtime/browser-login/$PLATFORM/$PROFILE_ID"
STATUS_FILE="$SESSION_DIR/status.env"

if [[ ! -f "$STATUS_FILE" ]]; then
  echo "No active browser login session found for $PLATFORM/$PROFILE_ID" >&2
  exit 1
fi

# shellcheck disable=SC1090
source "$STATUS_FILE"

cat <<EOF
platform=$STATUS_PLATFORM
profile_id=$STATUS_PROFILE_ID
profile_dir=$STATUS_PROFILE_DIR
display=$STATUS_DISPLAY
browser=$STATUS_BROWSER_BIN
novnc_url=$STATUS_NOVNC_URL
vnc_password=$STATUS_VNC_PASSWORD
entry_url=$STATUS_ENTRY_URL
session_dir=$SESSION_DIR
EOF
