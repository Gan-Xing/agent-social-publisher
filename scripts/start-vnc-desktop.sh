#!/usr/bin/env bash
set -euo pipefail

VNC_DISPLAY="${ASP_VNC_DISPLAY:-:1}"
VNC_GEOMETRY="${ASP_VNC_GEOMETRY:-1680x1050}"
VNC_DEPTH="${ASP_VNC_DEPTH:-24}"
XSTARTUP_PATH="${ASP_VNC_XSTARTUP:-$HOME/.vnc/xstartup}"

exec /usr/bin/vncserver \
  -fg \
  "$VNC_DISPLAY" \
  -localhost yes \
  -geometry "$VNC_GEOMETRY" \
  -depth "$VNC_DEPTH" \
  -UseBlacklist no \
  -SecurityTypes None \
  -xstartup "$XSTARTUP_PATH"
