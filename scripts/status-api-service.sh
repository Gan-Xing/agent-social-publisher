#!/usr/bin/env bash
set -euo pipefail

SERVICE_NAME="com.ganxing.agent-social-publisher-api.service"

systemctl --user status --no-pager "$SERVICE_NAME"
