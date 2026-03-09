#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PLATFORM="${ASP_LOGIN_PLATFORM:-x}"
ACCOUNT_KEY="${ASP_LOGIN_ACCOUNT_KEY:-main}"
PROFILE_ID="${ASP_LOGIN_PROFILE_ID:-${PLATFORM}-${ACCOUNT_KEY}}"
ENTRY_URL="${ASP_LOGIN_ENTRY_URL:-}"
BIND_HOST="${ASP_LOGIN_BIND_HOST:-0.0.0.0}"
PROFILE_ROOT="${ASP_BROWSER_PROFILE_ROOT:-$ROOT_DIR/runtime/browsers/profiles}"
PROFILE_DIR="$PROFILE_ROOT/$PLATFORM/$PROFILE_ID"
SESSION_DIR="$ROOT_DIR/runtime/browser-login/$PLATFORM/$PROFILE_ID"
PID_DIR="$SESSION_DIR/pids"
LOG_DIR="$SESSION_DIR/logs"
STATUS_FILE="$SESSION_DIR/status.env"
PASSWORD_FILE="$SESSION_DIR/vnc.pass"
PASSWORD_TEXT_FILE="$SESSION_DIR/vnc-password.txt"
SCREEN_WIDTH="${ASP_LOGIN_SCREEN_WIDTH:-1440}"
SCREEN_HEIGHT="${ASP_LOGIN_SCREEN_HEIGHT:-960}"
SCREEN_DEPTH="${ASP_LOGIN_SCREEN_DEPTH:-24}"
DISPLAY_BASE="${ASP_LOGIN_DISPLAY_BASE:-99}"
VNC_PORT_BASE="${ASP_LOGIN_VNC_PORT_BASE:-5911}"
NOVNC_PORT_BASE="${ASP_LOGIN_NOVNC_PORT_BASE:-6101}"
BROWSER_BIN="${ASP_BROWSER_EXECUTABLE_PATH:-}"

resolve_entry_url() {
  case "$PLATFORM" in
    x)
      printf '%s\n' "https://x.com/home"
      ;;
    *)
      printf '%s\n' "https://example.com"
      ;;
  esac
}

if [[ -z "$ENTRY_URL" ]]; then
  ENTRY_URL="$(resolve_entry_url)"
fi

if [[ -z "$BROWSER_BIN" ]]; then
  for candidate in /usr/bin/google-chrome-stable /usr/bin/google-chrome /usr/bin/chromium /usr/bin/chromium-browser /usr/bin/microsoft-edge; do
    if [[ -x "$candidate" ]]; then
      BROWSER_BIN="$candidate"
      break
    fi
  done
fi

if [[ -z "$BROWSER_BIN" ]]; then
  echo "No supported browser binary found. Set ASP_BROWSER_EXECUTABLE_PATH." >&2
  exit 1
fi

mkdir -p "$PROFILE_DIR" "$PID_DIR" "$LOG_DIR"

is_pid_alive() {
  local pid="$1"
  [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null
}

read_pid() {
  local file="$1"
  if [[ -f "$file" ]]; then
    tr -d '[:space:]' <"$file"
  fi
}

is_port_in_use() {
  local port="$1"
  ss -ltn | awk 'NR > 1 { print $4 }' | grep -Eq "(^|:)$port$"
}

pick_free_port() {
  local port="$1"
  while is_port_in_use "$port"; do
    port=$((port + 1))
  done
  printf '%s\n' "$port"
}

display_in_use() {
  local display_number="$1"
  [[ -e "/tmp/.X${display_number}-lock" || -S "/tmp/.X11-unix/X${display_number}" ]]
}

pick_free_display() {
  local display_number="$1"
  while display_in_use "$display_number"; do
    display_number=$((display_number + 1))
  done
  printf '%s\n' "$display_number"
}

print_status() {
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

Use the noVNC URL above, log into the platform in that browser window, then stop the temporary login session with:
  pnpm login:x:stop
EOF
}

existing_websockify_pid="$(read_pid "$PID_DIR/websockify.pid")"
if is_pid_alive "$existing_websockify_pid"; then
  print_status
  exit 0
fi

DISPLAY_NUMBER="$(pick_free_display "$DISPLAY_BASE")"
DISPLAY=":$DISPLAY_NUMBER"
VNC_PORT="$(pick_free_port "$VNC_PORT_BASE")"
NOVNC_PORT="$(pick_free_port "$NOVNC_PORT_BASE")"

if [[ ! -f "$PASSWORD_TEXT_FILE" ]]; then
  PASSWORD="$(openssl rand -hex 8)"
  printf '%s\n' "$PASSWORD" >"$PASSWORD_TEXT_FILE"
  chmod 600 "$PASSWORD_TEXT_FILE"
else
  PASSWORD="$(tr -d '[:space:]' <"$PASSWORD_TEXT_FILE")"
fi

x11vnc -storepasswd "$PASSWORD" "$PASSWORD_FILE" >/dev/null
chmod 600 "$PASSWORD_FILE"

setsid Xvfb "$DISPLAY" -screen 0 "${SCREEN_WIDTH}x${SCREEN_HEIGHT}x${SCREEN_DEPTH}" -ac -nolisten tcp \
  >"$LOG_DIR/xvfb.log" 2>&1 &
echo "$!" >"$PID_DIR/xvfb.pid"
sleep 1

setsid env DISPLAY="$DISPLAY" openbox >"$LOG_DIR/openbox.log" 2>&1 &
echo "$!" >"$PID_DIR/openbox.pid"
sleep 1

setsid env DISPLAY="$DISPLAY" "$BROWSER_BIN" \
  --user-data-dir="$PROFILE_DIR" \
  --no-first-run \
  --no-default-browser-check \
  --password-store=basic \
  --disable-dev-shm-usage \
  --window-size="${SCREEN_WIDTH},${SCREEN_HEIGHT}" \
  --new-window \
  "$ENTRY_URL" >"$LOG_DIR/browser.log" 2>&1 &
echo "$!" >"$PID_DIR/browser.pid"
sleep 2

setsid x11vnc \
  -display "$DISPLAY" \
  -rfbauth "$PASSWORD_FILE" \
  -rfbport "$VNC_PORT" \
  -forever \
  -shared \
  -localhost \
  >"$LOG_DIR/x11vnc.log" 2>&1 &
echo "$!" >"$PID_DIR/x11vnc.pid"
sleep 1

setsid websockify --web /usr/share/novnc "$BIND_HOST:$NOVNC_PORT" "127.0.0.1:$VNC_PORT" \
  >"$LOG_DIR/websockify.log" 2>&1 &
echo "$!" >"$PID_DIR/websockify.pid"
sleep 1

HOST_IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
NOVNC_PATH="/vnc.html?autoconnect=1&resize=remote"

if [[ -n "$HOST_IP" ]]; then
  NOVNC_URL="http://$HOST_IP:$NOVNC_PORT$NOVNC_PATH"
else
  NOVNC_URL="http://127.0.0.1:$NOVNC_PORT$NOVNC_PATH"
fi

{
  printf 'STATUS_PLATFORM=%q\n' "$PLATFORM"
  printf 'STATUS_PROFILE_ID=%q\n' "$PROFILE_ID"
  printf 'STATUS_PROFILE_DIR=%q\n' "$PROFILE_DIR"
  printf 'STATUS_DISPLAY=%q\n' "$DISPLAY"
  printf 'STATUS_BROWSER_BIN=%q\n' "$BROWSER_BIN"
  printf 'STATUS_NOVNC_URL=%q\n' "$NOVNC_URL"
  printf 'STATUS_VNC_PASSWORD=%q\n' "$PASSWORD"
  printf 'STATUS_ENTRY_URL=%q\n' "$ENTRY_URL"
  printf 'STATUS_VNC_PORT=%q\n' "$VNC_PORT"
  printf 'STATUS_NOVNC_PORT=%q\n' "$NOVNC_PORT"
} >"$STATUS_FILE"

print_status
