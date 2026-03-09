#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PLATFORM="${ASP_LOGIN_PLATFORM:-x}"
ACCOUNT_KEY="${ASP_LOGIN_ACCOUNT_KEY:-main}"
PROFILE_ID="${ASP_LOGIN_PROFILE_ID:-${PLATFORM}-${ACCOUNT_KEY}}"
SESSION_DIR="$ROOT_DIR/runtime/browser-login/$PLATFORM/$PROFILE_ID"
PID_DIR="$SESSION_DIR/pids"

kill_group_from_pid_file() {
  local file="$1"
  if [[ ! -f "$file" ]]; then
    return
  fi

  local pid
  pid="$(tr -d '[:space:]' <"$file")"
  if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
    kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
    sleep 1
    kill -KILL -- "-$pid" 2>/dev/null || kill -KILL "$pid" 2>/dev/null || true
  fi
  rm -f "$file"
}

kill_group_from_pid_file "$PID_DIR/websockify.pid"
kill_group_from_pid_file "$PID_DIR/x11vnc.pid"
kill_group_from_pid_file "$PID_DIR/browser.pid"
kill_group_from_pid_file "$PID_DIR/openbox.pid"
kill_group_from_pid_file "$PID_DIR/xvfb.pid"

rm -f "$SESSION_DIR/status.env"

echo "Stopped browser login session for $PLATFORM/$PROFILE_ID"
