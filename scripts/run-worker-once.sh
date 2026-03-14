#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOCK_DIR="${ASP_WORKER_LOCK_DIR:-$ROOT_DIR/runtime/locks}"
LOCK_FILE="${ASP_WORKER_LOCK_FILE:-$LOCK_DIR/publish-worker.lock}"

mkdir -p "$LOCK_DIR"

if ! command -v flock >/dev/null 2>&1; then
  echo "flock is required to run the worker safely" >&2
  exit 1
fi

exec 9>"$LOCK_FILE"

if ! flock -n 9; then
  echo "worker run skipped because another worker process already holds $LOCK_FILE"
  exit 0
fi

cd "$ROOT_DIR"
exec pnpm worker
