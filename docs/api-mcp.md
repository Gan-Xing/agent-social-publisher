# API And MCP Draft

## API Shape

The HTTP API should be low-level and stable.

Suggested resources:

- `GET /`
- `POST /media/upload`
- `GET /media`
- `GET /media/:id`
- `POST /ideas`
- `GET /ideas`
- `GET /ideas/:id`
- `POST /drafts`
- `PATCH /drafts/:id`
- `POST /jobs/validate`
- `POST /jobs/publish`
- `POST /jobs/schedule`
- `POST /jobs/:id/approve`
- `POST /jobs/:id/cancel`
- `POST /jobs/:id/run`
- `POST /jobs/:id/retry`
- `GET /jobs`
- `GET /jobs/:id`
- `GET /jobs/:id/receipt`
- `GET /platforms`
- `GET /accounts`
- `GET /preflight`
- `GET /readiness-plan`
- `GET /account-evidence`
- `POST /account-evidence`

Current media-ingestion note:

- `POST /media/upload` currently accepts a raw body stream
- callers should pass `filename` as a query param or `x-filename` header
- `kind` may be supplied as a query param for `video`, `image`, `audio`, or `other`
- uploaded files are stored in the managed runtime media root and persisted as `MediaAsset` records

Current idea-ingestion note:

- `POST /ideas` accepts structured JSON
- `sourceDate` groups ideas by day for later operator filtering
- `linkedMediaAssetIds` lets an idea reference uploaded media assets
- the idea record is separate from drafts so the same idea can later feed one or more publishable drafts

Current workbench note:

- after `pnpm build:web`, the API server also serves the operator workbench shell from `/`
- the first workbench slice is intentionally thin: upload media, capture ideas, preview a shared draft payload, validate it against server rules, and optionally call `publish_now`
- if `ASP_HTTP_BASIC_AUTH_USERNAME` and `ASP_HTTP_BASIC_AUTH_PASSWORD` are set, the HTTP surface is protected with Basic Auth

## MCP Tool Shape

The MCP surface should be high-level and agent-friendly.

Implemented tools:

- `open_platform_login_page`
- `render_text_image_card`
- `publish_text_image_post`
- `publish_project_update_to_x`
- `create_draft`
- `list_platform_capabilities`
- `list_accounts`
- `list_platform_readiness_plan`
- `list_publish_jobs`
- `run_preflight_check`
- `list_account_evidence`
- `record_account_evidence`
- `validate_publish_targets`
- `publish_now`
- `schedule_publish`
- `approve_publish_job`
- `cancel_publish_job`
- `run_publish_job`
- `get_publish_status`
- `retry_publish_job`
- `get_publish_receipt`

Planned tools:

- `update_draft`

## Tool Design Rules

- accept structured input only
- return normalized JSON only
- never return platform-specific raw blobs unless explicitly requested
- include `next_actions` when the request is incomplete
- include `requires_approval` when execution must pause
- publishing tools should support safe rehearsal paths such as `dryRun`
- browser-login tools should return reconnect details for the server desktop session
- text-image publishing should support both explicit images and generated card assets
- account and platform listing should reflect runtime evidence, not only schema-level intent

## Example Agent Flow

1. `open_platform_login_page`
2. complete login in the server-side browser, then close that browser window
3. `publish_project_update_to_x` or `publish_text_image_post`

Alternative lower-level flow:

1. `create_draft`
2. `validate_publish_targets`
3. `publish_now` or `schedule_publish`
4. optionally `run_publish_job` or local worker execution
5. `get_publish_receipt`

## Current Text-Image Rules

- `publish_text_image_post` accepts explicit image assets
- if no images are supplied, it auto-generates a social card image from the text and title
- `publish_project_update_to_x` is the first high-level workflow tool and wraps text composition, card rendering, and X text-image publishing in one call
- real execution for `publish_text_image_post` now creates a stored draft and runs through the shared job lifecycle
- `publish_project_update_to_x` inherits the same shared job, approval, and receipt behavior through `publish_text_image_post`
- `dryRun` remains a thin direct rehearsal path rather than a persisted shared job
- `list_accounts` returns persisted inventory records discovered from runtime browser profiles
- `list_platform_readiness_plan` returns a mode-aware operator plan for each platform, including whether the next step is login bootstrap, login verification, or live proof
- `run_preflight_check` returns a runtime readiness report covering the sqlite store, worker timer, queue pressure, active login sessions, and account-aware platform states
- `run_preflight_check` now also reports the shared desktop surface state, including VNC/noVNC service health, the managed display target, and whether the configured browser executable actually exists
- `run_preflight_check` now also includes a recent failed-job digest and explicit retryable job IDs, so the next operator action can be chosen directly from the preflight report
- `list_publish_jobs` returns recent job overviews with queue-facing `nextAction`, `isDue`, `canRetry`, and receipt summaries, so operators can inspect backlog without opening the sqlite file directly
- `cancel_publish_job` cancels a pre-execution job so it no longer blocks the queue; this is the safe path for backlog hygiene when you do not want to run or retry the job yet
- `list_account_evidence` returns persisted explicit runtime evidence records for managed accounts
- `record_account_evidence` persists a login-proof or publish-proof observation and refreshes account-aware readiness
- `list_platform_capabilities` returns account-aware readiness data with `ready`, `authenticated`, `implemented`, and `planned` platform states, plus mode-level `implementedModes`, `authenticatedModes`, and `readyModes`
- account-aware readiness now distinguishes `authenticated` from `ready`, so a managed profile can be verified before a deliberate publish proof exists
- the current browser-based text-image connectors run on the server desktop display `:1`
- `publish_text_image_post` currently has shared browser connector wiring for `x`, `xiaohongshu`, `douyin`, `weibo`, `xueqiu`, `baijiahao`, `wechat_official_account`, and `wechat_channels`
- `douyin` currently appears as `implemented` until a managed browser profile is logged in and verified through runtime evidence
- `weibo` currently appears as `implemented` until a managed browser profile is logged in and verified through runtime evidence
- `xueqiu` currently appears as `implemented` until a managed browser profile is logged in and verified through runtime evidence
- `baijiahao` currently appears as `implemented` until a managed browser profile is logged in and verified through runtime evidence
- `wechat_official_account` currently appears as `implemented` until a managed browser profile is logged in and verified through runtime evidence
- `wechat_channels` currently appears as `implemented` until a managed browser profile is logged in and verified through runtime evidence
- lower-level `create_draft -> validate_publish_targets -> publish_now` can now carry `x` video drafts through the shared lifecycle
- lower-level `create_draft -> validate_publish_targets -> publish_now` can now also carry `bilibili` video drafts through the shared lifecycle
- lower-level `create_draft -> validate_publish_targets -> publish_now` can now also carry `tiktok` video drafts through the shared lifecycle
- `schedule_publish` currently requires all targets in the draft to share the same `scheduledFor` timestamp
- the local worker entrypoint is `pnpm worker`
- the user-service wrapper is `pnpm worker:once`
- the recommended unattended drain path is the `com.ganxing.agent-social-publisher-worker.timer` user timer
- the platform browser window must be closed before publish, because Chrome cannot reopen the same persistent profile while that profile is already in use

## Example Receipt Shape

```json
{
  "job_id": "job_123",
  "status": "published",
  "results": [
    {
      "platform": "x",
      "status": "published",
      "external_id": "1900123456789",
      "url": "https://x.com/example/status/1900123456789"
    }
  ],
  "audit_id": "audit_123"
}
```
