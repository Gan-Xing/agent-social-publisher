#!/usr/bin/env bash
set -euo pipefail

SERVICE_NAME="com.ganxing.agent-social-publisher-worker.service"
TIMER_NAME="com.ganxing.agent-social-publisher-worker.timer"

systemctl --user status --no-pager "$SERVICE_NAME" || true
systemctl --user status --no-pager "$TIMER_NAME" || true
systemctl --user list-timers "$TIMER_NAME" --all --no-pager || true
journalctl --user -u "$SERVICE_NAME" -n 20 --no-pager || true
