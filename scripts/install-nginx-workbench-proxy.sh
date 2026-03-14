#!/usr/bin/env bash
set -euo pipefail

if [[ "${1:-}" == "" || "${2:-}" == "" ]]; then
  echo "usage: $0 <basic-auth-username> <basic-auth-password>" >&2
  exit 1
fi

USERNAME="$1"
PASSWORD="$2"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NGINX_SITE_NAME="agent-social-publisher-10006"
NGINX_SITE_SRC="$ROOT_DIR/ops/nginx/${NGINX_SITE_NAME}.conf"
NGINX_SITE_DST="/etc/nginx/sites-available/${NGINX_SITE_NAME}"
NGINX_SITE_LINK="/etc/nginx/sites-enabled/${NGINX_SITE_NAME}"
HTPASSWD_PATH="/etc/nginx/.htpasswd-agent-social-publisher-10006"

if ! command -v nginx >/dev/null 2>&1; then
  echo "nginx is required" >&2
  exit 1
fi

if ! command -v openssl >/dev/null 2>&1; then
  echo "openssl is required" >&2
  exit 1
fi

install -m 0644 "$NGINX_SITE_SRC" "$NGINX_SITE_DST"
printf '%s:%s\n' "$USERNAME" "$(openssl passwd -apr1 "$PASSWORD")" >"$HTPASSWD_PATH"
chown root:www-data "$HTPASSWD_PATH"
chmod 0640 "$HTPASSWD_PATH"

ln -sf "$NGINX_SITE_DST" "$NGINX_SITE_LINK"

nginx -t
systemctl reload nginx
