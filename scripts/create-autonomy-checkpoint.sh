#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CHECKPOINT_DIR="$ROOT_DIR/ops/autonomy/checkpoints"
mkdir -p "$CHECKPOINT_DIR"

TITLE="${1:-checkpoint}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
SLUG="$(printf '%s' "$TITLE" | tr '[:upper:]' '[:lower:]' | sed -E 's/[^a-z0-9]+/-/g; s/^-+//; s/-+$//')"

if [[ -z "$SLUG" ]]; then
  SLUG="checkpoint"
fi

FILE_PATH="$CHECKPOINT_DIR/${TIMESTAMP}-${SLUG}.md"
BRANCH="$(git -C "$ROOT_DIR" rev-parse --abbrev-ref HEAD 2>/dev/null || echo unknown)"
HEAD_SHA="$(git -C "$ROOT_DIR" rev-parse --short HEAD 2>/dev/null || echo unknown)"
GIT_STATUS="$(git -C "$ROOT_DIR" status --short 2>/dev/null || true)"

if [[ -z "$GIT_STATUS" ]]; then
  GIT_STATUS="clean"
fi

cat > "$FILE_PATH" <<EOF
# Checkpoint

- Timestamp (UTC): $TIMESTAMP
- Title: $TITLE
- Branch: $BRANCH
- HEAD: $HEAD_SHA

## Phase

TBD

## Primary Objective

TBD

## Work Completed

TBD

## Verification

TBD

## Current References

- [backlog.md](../backlog.md)
- [blockers.md](../blockers.md)

## Git Status

\`\`\`text
$GIT_STATUS
\`\`\`

## Next Candidates

- TBD

## Stop Or Continue

TBD
EOF

printf '%s\n' "$FILE_PATH"
