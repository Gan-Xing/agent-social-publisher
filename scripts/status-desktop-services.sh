#!/usr/bin/env bash
set -euo pipefail

VNC_SERVICE_NAME="com.ganxing.agent-social-publisher-vnc.service"
NOVNC_SERVICE_NAME="com.ganxing.agent-social-publisher-novnc.service"

systemctl --user status --no-pager "$VNC_SERVICE_NAME" || true
systemctl --user status --no-pager "$NOVNC_SERVICE_NAME" || true
/usr/bin/vncserver -list || true
