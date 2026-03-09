#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
UNIT_SRC_DIR="$ROOT_DIR/ops/systemd/user"
UNIT_DST_DIR="$HOME/.config/systemd/user"

mkdir -p "$UNIT_DST_DIR"

install -m 0644 \
  "$UNIT_SRC_DIR/com.ganxing.agent-social-publisher-vnc.service" \
  "$UNIT_DST_DIR/com.ganxing.agent-social-publisher-vnc.service"

install -m 0644 \
  "$UNIT_SRC_DIR/com.ganxing.agent-social-publisher-novnc.service" \
  "$UNIT_DST_DIR/com.ganxing.agent-social-publisher-novnc.service"

manual_novnc_pattern='websockify -D --web=/usr/share/novnc --log-file=/tmp/novnc-6080.log 127.0.0.1:6080 127.0.0.1:5901'

if /usr/bin/vncserver -list | awk 'NR > 3 { print $1 }' | grep -Fxq '1'; then
  /usr/bin/vncserver -kill :1 -clean >/dev/null 2>&1 || true
fi

pkill -f "$manual_novnc_pattern" >/dev/null 2>&1 || true

systemctl --user daemon-reload
systemctl --user enable --now com.ganxing.agent-social-publisher-vnc.service
systemctl --user enable --now com.ganxing.agent-social-publisher-novnc.service

systemctl --user status --no-pager com.ganxing.agent-social-publisher-vnc.service
systemctl --user status --no-pager com.ganxing.agent-social-publisher-novnc.service
