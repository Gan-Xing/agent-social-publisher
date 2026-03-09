#!/usr/bin/env bash
set -euo pipefail

NOVNC_BIND="${ASP_NOVNC_BIND:-127.0.0.1:6080}"
NOVNC_TARGET="${ASP_NOVNC_TARGET:-127.0.0.1:5901}"
NOVNC_WEB_ROOT="${ASP_NOVNC_WEB_ROOT:-/usr/share/novnc}"
NOVNC_HEARTBEAT="${ASP_NOVNC_HEARTBEAT:-30}"

exec /usr/bin/websockify \
  --web "$NOVNC_WEB_ROOT" \
  --heartbeat "$NOVNC_HEARTBEAT" \
  "$NOVNC_BIND" \
  "$NOVNC_TARGET"
