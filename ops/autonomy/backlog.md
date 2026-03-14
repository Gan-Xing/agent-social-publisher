# Backlog

## Now

### 1. Make Stored-Draft Publish Real

- Status: `completed`
- Why: this closes the largest gap between the generic job flow and the real connector layer
- Scope:
  - route `publish_now` into real connector execution for `x` and `xiaohongshu`
  - persist real receipts and failure data
  - update job status transitions to reflect actual execution

### 2. Align High-Level MCP Publish Tools With The Shared Core

- Status: `completed`
- Why: current one-shot tools should become wrappers, not parallel execution paths
- Scope:
  - keep `publish_text_image_post` and `publish_project_update_to_x`
  - move shared lifecycle behavior into the core path

### 3. Add A Worker-Oriented Queue Path

- Status: `completed`
- Why: scheduling and retry logic should not be bolted onto a synchronous publish shortcut
- Scope:
  - queue execution state
  - worker entrypoint
  - retry-safe transitions

## Next

### 4. Add Truthful Account Inventory

- Status: `completed`
- Why: capability reporting should reflect actual usable accounts, not only schema-level platform support

### 5. Add One More Platform Through The Shared Path

- Status: `completed`
- Why: platform expansion is lower value than finishing the shared execution core
- Preferred candidates:
  - `douyin`
  - `bilibili`
- Current outcome:
  - `douyin` now has a shared-path browser connector for `text_image`
  - account inventory reports `douyin` as `implemented` until a real managed profile is verified
  - `weibo` now also has a shared-path browser connector for `text_image`
  - account inventory reports `weibo` as `implemented` until a real managed profile is verified
  - `xueqiu` now also has a shared-path browser connector for `text_image`
  - account inventory reports `xueqiu` as `implemented` until a real managed profile is verified
  - `baijiahao` now also has a shared-path browser connector for `text_image`
  - account inventory reports `baijiahao` as `implemented` until a real managed profile is verified
  - `wechat_channels` now also has a shared-path browser connector for `text_image`
  - account inventory reports `wechat_channels` as `implemented` until a real managed profile is verified
  - `wechat_official_account` now also has a shared-path browser connector for `text_image`
  - account inventory reports `wechat_official_account` as `implemented` until a real managed profile is verified
  - the original 10-platform target matrix is now present in `/platforms` as either `ready` or `implemented`

### 6. Add The First Real Video Path

- Status: `in_progress`
- Why: video is strategically important but should reuse the same lifecycle and worker path
- Current outcome:
  - `x` video drafts can now run through the shared stored-draft and job lifecycle
  - platform inventory is now mode-aware, so `implementedModes` can include `video` without falsely marking `readyModes` as video-ready
  - `bilibili` now has a first shared-path browser connector for `video`
  - account inventory reports `bilibili` as `implemented` until a real managed profile is verified
  - `tiktok` now also has a shared-path browser connector for `video`
  - account inventory reports `tiktok` as `implemented` until a real managed profile is verified
  - live video publish proof is still pending a deliberate asset and runtime verification pass

### 7. Serviceize The Worker Path

- Status: `completed`
- Why: queueing only becomes operationally useful once the worker can drain scheduled jobs without manual shell intervention
- Current outcome:
  - the repo now ships a `systemd --user` worker service and once-per-minute timer
  - `pnpm worker:once` wraps the existing worker entrypoint with lock-based single-instance protection
  - install and status scripts keep worker operations inside the repo instead of requiring manual unit edits

### 8. Persist Explicit Runtime Readiness Evidence

- Status: `completed`
- Why: once the full platform matrix exists, the next bottleneck is proving which accounts are merely logged in versus actually publish-ready
- Current outcome:
  - account inventory now supports explicit runtime evidence records per platform, account, and mode
  - `/platforms` can distinguish `authenticated` from `ready`
  - API and MCP now expose evidence listing and recording for managed accounts

### 9. Add A Repo-Native Preflight And Live-Proof Runbook

- Status: `completed`
- Why: once readiness evidence exists, operators need a repeatable way to inspect runtime health before and after a deliberate live-proof session
- Current outcome:
  - `pnpm preflight` now summarizes runtime store health, worker timer state, queue pressure, active login sessions, and account-aware readiness
  - `GET /preflight` and MCP `run_preflight_check` expose the same report to agents
  - `docs/live-proof-runbook.md` defines the standard implemented -> authenticated -> ready promotion path

### 10. Add A Repo-Native Publish-Job Ops View

- Status: `completed`
- Why: queue counts alone are not enough once real jobs and receipts accumulate in the sqlite store
- Current outcome:
  - `listPublishJobs` now returns recent job overviews with `isDue`, `canRetry`, and queue-facing `nextAction`
  - `GET /jobs`, MCP `list_publish_jobs`, and `pnpm jobs` expose the same recent-job report
  - operators can now identify retryable failed jobs and published receipt summaries without opening sqlite directly

### 11. Add Safe Publish-Job Cancellation

- Status: `completed`
- Why: once real queued jobs exist, operators need a backlog-hygiene path that does not require enabling the worker timer or triggering retries
- Current outcome:
  - queued and approval-gated jobs can now be cancelled through the shared core before execution
  - `POST /jobs/:id/cancel`, MCP `cancel_publish_job`, and `pnpm cancel-job` expose the same safe cancellation path
  - recent job overviews now expose `canCancel`, so operators can distinguish backlog cleanup from execution decisions

### 12. Add Desktop Runtime Readiness To Preflight

- Status: `completed`
- Why: managed login and desktop-assisted live proof depend on the shared VNC/noVNC surface, not only on queue and worker health
- Current outcome:
  - preflight now reports VNC/noVNC service state, `DISPLAY`, browser executable resolution, and desktop runtime mode
  - `pnpm services:desktop:status` now surfaces the desktop service state directly from the repo
  - operators can confirm the server-side interactive browser surface before the next managed login session

### 13. Add Failed-Job Digest To Preflight

- Status: `completed`
- Why: once queued backlog is cleared, the next operator question is which historical failures are retryable and why they failed
- Current outcome:
  - preflight now includes `recentFailedJobs` with retryability, last normalized error, and target platforms
  - `nextActions` now points directly at retryable failed job IDs when they exist
  - operators no longer need a second query just to discover which failed jobs deserve manual review

### 14. Add A Repo-Native Platform Readiness Plan

- Status: `completed`
- Why: once readiness evidence and preflight exist, operators still need a direct answer to which platform and mode should be logged in, verified, or live-proofed next
- Current outcome:
  - `listPlatformReadinessPlan` now derives a mode-aware operator plan from account inventory and evidence state
  - `GET /readiness-plan`, MCP `list_platform_readiness_plan`, and `pnpm readiness-report` expose the same report
  - operators can now tell whether each platform and mode needs login bootstrap, login verification, or live proof without reconstructing that logic by hand

## Deferred

- dashboard work
- analytics and BI
- comment and inbox features
- broad refactors without direct delivery impact
- new platform spikes that bypass the shared core
