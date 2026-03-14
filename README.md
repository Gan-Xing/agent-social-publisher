# agent-social-publisher

Self-hosted, AI-first social publishing infrastructure.

This project is not a traditional social media dashboard. It is an execution layer for agents such as Codex, Claude, or Telegram-based assistants.

The core idea:

- humans send natural-language publishing requests
- an AI agent turns intent into structured actions
- this system validates, schedules, publishes, retries, and returns receipts

## End Goals

The first hard requirements are simple:

1. automatically publish text-and-image posts to multiple platforms
2. automatically publish video posts to multiple platforms

The long-term goal is an execution engine that an AI agent can call from chat.

## Design Principles

- API-first: every core capability must be callable over JSON
- MCP-first: agents should use tools, not fragile prompt-only flows
- self-hosted: accounts, drafts, logs, and queues stay on your server
- connector-based: each platform is isolated behind a stable interface
- auditable: every publish attempt has state, logs, and a receipt
- safe-by-default: high-risk actions support approval and dry-run

## Initial Targets

- X
- TikTok
- Douyin
- Xiaohongshu
- Bilibili
- WeChat Official Account or Channels
- Weibo
- Baijiahao
- Xueqiu

See [docs/platforms.md](/home/ubuntu/dev/agent-social-publisher/docs/platforms.md) for the full target list and MVP scope.

## Non-Goals For V0

- a heavy end-user dashboard
- full analytics and BI
- automatic content generation inside the core service
- supporting every platform from day one

## Repository Layout

- `docs/`: product, architecture, MVP, and API/MCP design notes
- `apps/api/`: HTTP API for drafts, jobs, accounts, and receipts
- `apps/mcp-server/`: MCP server exposing agent-facing tools
- `packages/core/`: publish workflow, job state machine, and policies
- `packages/connectors/`: per-platform adapters
- `packages/schemas/`: shared request/response schemas

## First Milestone

Build a narrow but reliable path:

1. create a draft
2. validate targets
3. request approval when needed
4. publish now or schedule
5. return a receipt

Reference projects are listed in [docs/reference-projects.md](/home/ubuntu/dev/agent-social-publisher/docs/reference-projects.md).

Browser runtime rules are captured in [docs/browser-runtime.md](/home/ubuntu/dev/agent-social-publisher/docs/browser-runtime.md).
X-specific operational guidance is captured in [docs/x-operations.md](/home/ubuntu/dev/agent-social-publisher/docs/x-operations.md).
Readiness and live-proof guidance is captured in [docs/live-proof-runbook.md](/home/ubuntu/dev/agent-social-publisher/docs/live-proof-runbook.md).

## Getting Started

```bash
pnpm install
pnpm typecheck
pnpm preflight
pnpm readiness-report
pnpm jobs -- --limit 10
pnpm dev:api
pnpm dev:web
pnpm mcp
```

Default local API port:

- `http://127.0.0.1:8787`

Default local workbench dev port:

- `http://127.0.0.1:4173`

## Current Status

Minimal runnable scaffold:

- shared TypeScript schemas
- SQLite-backed draft, job, and receipt persistence
- starter HTTP API
- starter MCP stdio server
- shared persistent browser runtime with system Chrome detection
- first X browser connector with dry-run-safe page automation
- first Xiaohongshu browser connector for text-image notes
- first Douyin text-image connector through the shared publish path
- first Weibo text-image connector through the shared publish path
- first Xueqiu text-image connector through the shared publish path
- first Baijiahao text-image connector through the shared publish path
- first WeChat Official Account text-image connector through the shared publish path
- first WeChat Channels text-image connector through the shared publish path
- first shared X video path through the generic draft and job lifecycle
- first Bilibili video connector through the shared publish path
- first TikTok video connector through the shared publish path
- MCP tools for browser login, social-card rendering, and text-image publishing
- persisted account inventory and account-aware platform readiness reporting
- persisted runtime evidence for authenticated vs publish-ready account states
- repo-native preflight reporting for worker, queue, login session, and readiness checks
- repo-native readiness plan reporting for every implemented platform and mode, with explicit next-step guidance
- repo-native desktop readiness reporting for the shared VNC/noVNC surface and managed browser binary
- repo-native failed-job digest inside preflight, so retryable failures are visible without a separate sqlite inspection step
- repo-native recent-job reporting with queue-facing action hints and receipt summaries
- user-level `systemd` worker service and timer for scheduled job draining with single-instance protection

Real platform publishing is still incomplete, but X, Xiaohongshu, Douyin, Weibo, Xueqiu, Baijiahao, WeChat Official Account, and WeChat Channels now share the same browser automation foundation for text-image flows. X video, Bilibili video, and TikTok video are now wired into the shared draft and job path, but live video proof is still pending. Douyin, Weibo, Xueqiu, Baijiahao, WeChat Official Account, WeChat Channels, Bilibili, and TikTok are currently `implemented` rather than `ready` until a managed profile is logged in and verified. The original 10-platform target matrix is now fully represented in account-aware inventory as either `ready` or `implemented`.

For one-time browser login against the shared persistent profile:

```bash
pnpm login:x
pnpm login:x:status
pnpm login:x:stop
```

The login session starts a temporary noVNC browser window backed by the same persistent browser profile that the selected platform connector uses.

To install the persistent desktop stack as user services:

```bash
pnpm services:desktop:install
pnpm services:desktop:status
```

To install the scheduled worker timer as a user service:

```bash
pnpm services:worker:install
pnpm services:worker:status
```

To install the public API + workbench service:

```bash
pnpm build:web
pnpm services:api:install
pnpm services:api:status
```

The application service itself now stays local-only and listens on:

- `http://127.0.0.1:10016`

To expose it publicly through nginx on port `10006`:

```bash
pnpm services:proxy:install -- ganxing meiting666
```

The nginx layer then listens on:

- `http://<server-ip>:10006`

Current `.env`-driven app variables:

- `PORT`
- `HOST`

Public Basic Auth is now handled by nginx `auth_basic`, not by the application process itself.

This installs a once-per-minute `systemd --user` timer that runs the existing worker entrypoint through a lock-protected wrapper. Enabling the timer does not change publish semantics, but it can execute due queued jobs from the live SQLite store, so treat it as an operational step rather than a harmless local dev command.

To register the MCP server with Codex:

```bash
codex mcp add agent_social_publisher -- pnpm -C /home/ubuntu/dev/agent-social-publisher mcp
```

The default publish store is SQLite at:

- `runtime/data/publishing.sqlite`

Useful environment variables:

- `ASP_PUBLISHING_STORE=sqlite|memory`
- `ASP_DATABASE_PATH=/absolute/path/to/publishing.sqlite`
- `ASP_WORKER_LIMIT=10`
- `ASP_WORKER_LOCK_DIR=/absolute/path/to/lock-dir`
- `ASP_WORKER_LOCK_FILE=/absolute/path/to/worker.lock`

If `publish_text_image_post` is called without images, the system now auto-generates a social card image and publishes with that generated asset.

`publish_text_image_post` now has connector support for:

- `x`
- `xiaohongshu`
- `douyin` (`implemented` until a verified profile is available)
- `weibo` (`implemented` until a verified profile is available)
- `xueqiu` (`implemented` until a verified profile is available)
- `baijiahao` (`implemented` until a verified profile is available)
- `wechat_official_account` (`implemented` until a verified profile is available)
- `wechat_channels` (`implemented` until a verified profile is available)

Account-aware inventory is now available through:

- `POST /media/upload?filename=<name>&kind=video|image|audio|other`
- `GET /media`
- `GET /media/:id`
- `POST /ideas`
- `GET /ideas`
- `GET /ideas/:id`
- `GET /accounts`
- `GET /platforms`
- `GET /preflight`
- `GET /readiness-plan`
- `GET /jobs`
- `POST /jobs/:id/cancel`
- `GET /account-evidence`
- `POST /account-evidence`
- MCP `list_accounts`
- MCP `list_platform_readiness_plan`
- MCP `list_publish_jobs`
- MCP `cancel_publish_job`
- MCP `list_platform_capabilities`
- MCP `run_preflight_check`
- MCP `list_account_evidence`
- MCP `record_account_evidence`

Recent publish-job inspection is also available locally through:

- `pnpm jobs -- --limit 10`
- `pnpm jobs -- --status failed --limit 5`
- `pnpm readiness-report`
- `pnpm cancel-job -- --job-id <job_id>`

`/platforms` now distinguishes:

- `implementedModes`: what the connector layer can do
- `authenticatedModes`: what a managed login surface has been explicitly verified to support
- `readyModes`: what publish-ready runtime evidence has actually proven

`POST /media/upload` is now the first ingestion endpoint for the planned operator workbench:

- it accepts a raw request body stream instead of Telegram-sized attachments
- the caller must provide `filename` as a query param or `x-filename` header
- the server stores the upload under `runtime/media/originals/YYYY/MM/DD/`
- the upload is hashed, deduplicated, and persisted as a `MediaAsset`
- `GET /media` and `GET /media/:id` expose the resulting asset records

`POST /ideas` is now the second ingestion endpoint for the planned operator workbench:

- it accepts structured JSON for reusable idea records
- `sourceDate` supports day-based idea grouping for later operator filtering
- `linkedMediaAssetIds` can attach one or more uploaded media assets
- `GET /ideas` and `GET /ideas/:id` expose the resulting idea records

The first workbench UI now exists in `apps/web`:

- `pnpm dev:web` starts the Vite operator workbench on `127.0.0.1:4173`
- `pnpm build:web` builds the workbench into `apps/web/dist`
- after a build, `pnpm dev:api` also serves the workbench shell from `/`
- the current UI supports large media upload, media browsing, idea capture, readiness-aware platform selection, server-side draft preview, and publish-now from the same compose surface

There is also a higher-level MCP tool for one-shot X updates:

- `publish_project_update_to_x`

It composes post text, renders a matching card image, and publishes the final text-image post through the shared X browser connector.
