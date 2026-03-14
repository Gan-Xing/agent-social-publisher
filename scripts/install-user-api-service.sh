#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
UNIT_SRC_DIR="$ROOT_DIR/ops/systemd/user"
UNIT_DST_DIR="$HOME/.config/systemd/user"
SERVICE_NAME="com.ganxing.agent-social-publisher-api.service"

mkdir -p "$UNIT_DST_DIR"

install -m 0644 \
  "$UNIT_SRC_DIR/$SERVICE_NAME" \
  "$UNIT_DST_DIR/$SERVICE_NAME"

systemctl --user daemon-reload
systemctl --user enable --now "$SERVICE_NAME"

systemctl --user status --no-pager "$SERVICE_NAME"
