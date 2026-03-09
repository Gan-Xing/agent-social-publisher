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

## Getting Started

```bash
pnpm install
pnpm typecheck
pnpm dev:api
pnpm mcp
```

Default local API port:

- `http://127.0.0.1:8787`

## Current Status

Minimal runnable scaffold:

- shared TypeScript schemas
- SQLite-backed draft, job, and receipt persistence
- starter HTTP API
- starter MCP stdio server
- shared persistent browser runtime with system Chrome detection
- first X browser connector with dry-run-safe page automation
- first Xiaohongshu browser connector for text-image notes
- MCP tools for browser login, social-card rendering, and text-image publishing

Real platform publishing is still incomplete, but X and Xiaohongshu now share the same browser automation foundation for text-image flows.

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
```

To register the MCP server with Codex:

```bash
codex mcp add agent_social_publisher -- pnpm -C /home/ubuntu/dev/agent-social-publisher mcp
```

The default publish store is SQLite at:

- `runtime/data/publishing.sqlite`

Useful environment variables:

- `ASP_PUBLISHING_STORE=sqlite|memory`
- `ASP_DATABASE_PATH=/absolute/path/to/publishing.sqlite`

If `publish_text_image_post` is called without images, the system now auto-generates a social card image and publishes with that generated asset.

`publish_text_image_post` now has connector support for:

- `x`
- `xiaohongshu`

There is also a higher-level MCP tool for one-shot X updates:

- `publish_project_update_to_x`

It composes post text, renders a matching card image, and publishes the final text-image post through the shared X browser connector.
