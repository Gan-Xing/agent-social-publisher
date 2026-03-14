# Delivery Plan

## Purpose

This document turns the current repository state into a practical delivery order.

The project goal is not to collect partial connector demos. The goal is to become a reliable execution engine that an agent can trust.

## Current Reality

- Real text-image publishing exists today through high-level flows for `x` and `xiaohongshu`.
- The generic draft and job flow now executes real platform connectors for `x` and `xiaohongshu`, including queued receipt reconciliation.
- A first worker-oriented queue path now exists for stored drafts, with persisted scheduling metadata and a local worker entrypoint.
- The worker path is now serviceized through a user-level `systemd` service and once-per-minute timer, so queued jobs no longer depend on ad hoc manual worker runs.
- The high-level text-image and project-update tools now use the shared stored-draft lifecycle for real execution, so approval and receipt semantics no longer bypass the core job flow.
- Automatic retries remain conservative by design: only failed jobs with normalized all-failed receipts can be re-queued safely.
- Account inventory now scans real browser profiles, persists discovered accounts, and classifies platform readiness from actual publish history.
- Platform inventory now separates `ready`, `implemented`, and `planned` states instead of exposing schema-only promises.
- A first third-platform path now exists: `douyin` text-image is implemented through the same stored-draft registry and account inventory flow, but still requires a verified managed profile to become `ready`.
- A second shared text-image expansion now exists: `weibo` text-image is implemented through the same stored-draft registry, login bootstrap, and account inventory flow, but still requires a verified managed profile to become `ready`.
- A third shared text-image expansion now exists: `xueqiu` text-image is implemented through the same stored-draft registry, login bootstrap, and account inventory flow, but still requires a verified managed profile to become `ready`.
- A fourth shared text-image expansion now exists: `baijiahao` text-image is implemented through the same stored-draft registry, login bootstrap, and account inventory flow, but still requires a verified managed profile to become `ready`.
- A fifth shared text-image expansion now exists: `wechat_channels` text-image is implemented through the same stored-draft registry, login bootstrap, and account inventory flow, but still requires a verified managed profile to become `ready`.
- A sixth shared text-image expansion now exists: `wechat_official_account` text-image is implemented through the same stored-draft registry, login bootstrap, and account inventory flow, but still requires a verified managed profile to become `ready`.
- A first shared video path now exists for `x`, and platform inventory now keeps `implementedModes` and `readyModes` separate so video support does not overstate runtime proof.
- A first video-first platform path now exists: `bilibili` video is implemented through the same shared draft and job lifecycle, but remains `implemented` until a managed profile and live proof exist.
- A second video-first platform path now exists: `tiktok` video is implemented through the same shared draft and job lifecycle, but remains `implemented` until a managed profile and live proof exist.
- The original 10-platform target matrix is now present in account-aware inventory as either `ready` or `implemented`, so the next bottleneck is runtime proof rather than connector existence.
- Explicit runtime evidence can now be stored separately from publish receipts, so inventory can distinguish `authenticated` from `ready` as live proof work proceeds.
- A repo-native preflight report now exists across CLI, API, and MCP, so operators can inspect worker health, queue pressure, active login sessions, and readiness gaps before a live-proof run.
- A repo-native recent-job report now exists across CLI, API, and MCP, so operators can inspect backlog details, retry candidates, and queue-facing next actions without opening sqlite directly.
- A safe job-cancellation path now exists across CLI, API, and MCP, so backlog cleanup no longer requires running or retrying queued jobs just to get the queue under control.
- A desktop-readiness layer now exists inside preflight, so operators can verify VNC/noVNC health, `DISPLAY`, and browser executable resolution before the next managed login or live-proof session.
- A failed-job digest now exists inside preflight, so operators can see retryable failures and their last normalized error without a second manual query.
- A repo-native readiness plan now exists across CLI, API, and MCP, so operators can see the exact next step for each platform and mode without reconstructing it from raw inventory and evidence state.

## Delivery Principles

- Prefer end-to-end working paths over isolated local improvements.
- Fix the shared execution path before adding more platforms.
- Keep one-shot workflow tools, but make them thin wrappers over the same core execution engine.
- Treat scheduling, retries, and approvals as execution concerns, not UI concerns.
- Defer broad refactors unless they unblock the current phase.
- Avoid expanding the platform matrix while the common publish lifecycle is still partly simulated.

## Phase 1: Make The Core Publish Path Real

### Objective

Unify the stored-draft publish flow with the real connector layer.

### Work

- Route `publish_now` from persisted drafts into connector execution.
- Persist real receipts, errors, and platform URLs.
- Support `manual` approval without bypassing real execution.
- Keep `publish_text_image_post` and `publish_project_update_to_x` aligned with the same execution model.
- Make draft and job status transitions reflect actual publish outcomes.

### Done When

- `create_draft -> validate_publish_targets -> publish_now -> get_publish_receipt` works for `x`.
- The same path works for `xiaohongshu`.
- Job records move through meaningful execution states instead of immediate simulated completion.
- Receipts contain real platform URLs and external identifiers when available.
- Failure paths persist enough detail to support retry and debugging.

### Non-Goals

- New platforms
- Scheduling
- Video publishing
- Broad schema redesign

## Phase 2: Stabilize Queueing, Scheduling, And Retries

### Objective

Turn one-off publish execution into a controlled job system.

### Work

- Add queued and running execution through a worker path.
- Support `scheduledFor` on targets.
- Keep retry behavior conservative enough to avoid duplicate real posts.
- Separate API request handling from publish execution timing.

### Done When

- Jobs can be queued now and executed later without changing connector contracts.
- A local worker can drain due jobs through the shared publish executor.
- Safe retry only re-queues failed jobs when the recorded receipt proves every target failed.

### Non-Goals

- Multi-platform fanout optimization
- Analytics
- Dashboard work

## Phase 3: Make Accounts And Capabilities Truthful

### Objective

Remove drift between what the system says it can do and what it can actually execute.

### Work

- Add a persistent account model or inventory layer.
- Add `GET /accounts` and equivalent agent-facing visibility only when backed by real data.
- Make platform capability responses account-aware where needed.
- Clearly separate `implemented`, `planned`, and `blocked` platform support.

### Done When

- Agents can discover which accounts exist and which platforms are actually ready to publish.
- Capability output no longer looks like a promise for unimplemented connector paths.

### Current Outcome

- `GET /accounts` and `list_accounts` now return persisted inventory records.
- `/platforms` and `list_platform_capabilities` now return account-aware readiness data.
- Profile directories without publish proof stay `discovered`; accounts with publish history become `ready`.

## Phase 4: Add One More Platform Through The Shared Path

### Objective

Prove that the unified publish engine scales past the current two connectors.

### Recommended Choice

Choose exactly one of:

- `douyin` if the near-term goal is Chinese short-video distribution
- `bilibili` if the near-term goal is more stable creator upload flows

### Work

- Implement one connector against the established publish pipeline.
- Reuse approval, receipt, worker, and account patterns from earlier phases.
- Limit the first version to one content mode if needed.

### Done When

- The new platform works through the same stored-draft and job lifecycle.
- No platform-specific one-off orchestration is required outside the connector layer.

### Current Outcome

- `douyin` text-image now resolves through the same registry and stored-draft lifecycle as `x` and `xiaohongshu`.
- `open_platform_login_page` can now bootstrap a managed `douyin` browser profile on the server desktop.
- `/platforms` reports `douyin` as `implemented` until a real profile is present and publish evidence upgrades it to `ready`.
- `weibo` text-image now resolves through the same registry and stored-draft lifecycle as the other browser-based text-image platforms.
- `open_platform_login_page` can now bootstrap a managed `weibo` browser profile on the server desktop.
- `/platforms` reports `weibo` as `implemented` until a real profile is present and publish evidence upgrades it to `ready`.
- `xueqiu` text-image now resolves through the same registry and stored-draft lifecycle as the other browser-based text-image platforms.
- `open_platform_login_page` can now bootstrap a managed `xueqiu` browser profile on the server desktop.
- `/platforms` reports `xueqiu` as `implemented` until a real profile is present and publish evidence upgrades it to `ready`.
- `baijiahao` text-image now resolves through the same registry and stored-draft lifecycle as the other browser-based text-image platforms.
- `open_platform_login_page` can now bootstrap a managed `baijiahao` browser profile on the server desktop.
- `/platforms` reports `baijiahao` as `implemented` until a real profile is present and publish evidence upgrades it to `ready`.
- `wechat_channels` text-image now resolves through the same registry and stored-draft lifecycle as the other browser-based text-image platforms.
- `open_platform_login_page` can now bootstrap a managed `wechat_channels` browser profile on the server desktop.
- `/platforms` reports `wechat_channels` as `implemented` until a real profile is present and publish evidence upgrades it to `ready`.
- `wechat_official_account` text-image now resolves through the same registry and stored-draft lifecycle as the other browser-based text-image platforms.
- `open_platform_login_page` can now bootstrap a managed `wechat_official_account` browser profile on the server desktop.
- `/platforms` reports `wechat_official_account` as `implemented` until a real profile is present and publish evidence upgrades it to `ready`.

## Phase 5: Add The First Real Video Path

### Objective

Move the system beyond text-image and prove the second universal content mode.

### Work

- Add video-specific validation and asset constraints.
- Add one real video connector through the same publish lifecycle.
- Normalize covers, duration limits, and receipt reporting.

### Done When

- At least one platform can publish video through the shared draft and job pipeline.
- The worker path supports both `text_image` and `video`.

### Current Outcome

- `x` video can now validate and execute through the same stored-draft and worker-oriented lifecycle as text-image jobs.
- The X connector already supported video at the platform layer; the shared executor was the missing link and is now open.
- Inventory now reports mode-aware readiness, so `x` can show video as `implemented` while only `text_image` is currently `ready`.
- `bilibili` video now resolves through the same shared draft pipeline and account inventory model.
- `open_platform_login_page` can now bootstrap a managed `bilibili` browser profile on the server desktop.
- `/platforms` reports `bilibili` as `implemented` with `video` mode only until runtime evidence upgrades it.
- `tiktok` video now resolves through the same shared draft pipeline and account inventory model.
- `open_platform_login_page` can now bootstrap a managed `tiktok` browser profile on the server desktop.
- `/platforms` reports `tiktok` as `implemented` with `video` mode only until runtime evidence upgrades it.

## Phase 6: Serviceize The Worker Path

### Objective

Turn the local worker entrypoint into a durable operational service instead of a command the operator has to remember to run.

### Work

- Add a `systemd --user` worker service and timer.
- Add single-instance protection so overlapping drains do not race each other.
- Add install and status scripts that keep service operations inside the repo.

### Done When

- Scheduled jobs can be drained automatically through a managed user timer.
- The repo exposes install and status commands for the worker service without manual unit editing.
- Overlapping worker runs skip safely instead of double-processing queued jobs.

### Current Outcome

- `pnpm services:worker:install` now installs `com.ganxing.agent-social-publisher-worker.timer`.
- `pnpm worker:once` now wraps the existing worker entrypoint with a lock file to prevent overlapping drains.
- `pnpm services:worker:status` surfaces the service, timer, and recent worker journal output.

## Phase 7: Add A Thin Operator Workbench

### Objective

Add a browser-based operator surface for large media upload, draft preparation, parameter preview, and multi-platform dispatch without turning the repository into a heavy social dashboard.

### Work

- Add managed media upload for large source videos.
- Add idea storage so text input from operators or agents can become reusable drafts.
- Add a thin web workbench that wraps the existing draft/job lifecycle.
- Show shared parameters and per-platform advanced parameters before publish.
- Freeze publish-time parameters into a dispatch snapshot or equivalent immutable handoff.
- Keep job status, readiness, and receipts unified with the existing API instead of creating a second execution path.

### Done When

- Large videos can be uploaded directly to the server outside Telegram limits.
- Operators can select one uploaded media asset or one dated idea and turn it into a shared draft.
- Operators can select multiple target platforms and review normalized parameters before publish.
- Publish execution still flows through the existing shared draft/job/receipt system.
- Later receipt inspection can still answer what exact target set and parameters were used at publish time.

### Non-Goals

- Comment reply features
- Full analytics dashboard
- In-browser video editing
- Subtitle and dubbing pipelines

See [operator-workbench-plan.md](/home/ubuntu/dev/agent-social-publisher/docs/operator-workbench-plan.md) for the product-facing scope and recommended UI architecture.

## Work That Should Stay Deferred

- Analytics dashboards
- BI and growth reporting
- Comment management
- Inbox or CRM features
- Content ideation inside the core service
- Large generic refactors without direct delivery impact

## Default Next Move

If no stronger product signal appears, the default next move is:

- run a deliberate live-proof pass for one of the implemented video paths, starting with `x`, `bilibili`, or `tiktok` depending on which account becomes available first
- otherwise, if interactive login is still unavailable, use the readiness plan and preflight surfaces to keep operator guidance sharp instead of expanding the platform matrix further
