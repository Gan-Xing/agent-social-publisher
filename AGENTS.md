# AGENTS.md

## MCP Server

This repository exposes a global Codex MCP server named `agent_social_publisher`.

## Improvement Loop

For open-ended repo improvement work, use these documents first:

- `docs/delivery-plan.md`
- `docs/improvement-loop.md`
- `docs/autonomous-delivery.md`
- `ops/autonomy/backlog.md`
- `ops/autonomy/blockers.md`

Default rules:

- choose one primary objective per iteration
- when working autonomously, complete a coherent batch instead of a single isolated change
- prefer shared execution-path bottlenecks over local polish
- stop when the next step is low-value, blocked, or mostly aesthetic
- do not replace product judgment with an autonomous infinite loop

- Start manually with:

```bash
pnpm mcp
```

- Global registration:

```bash
codex mcp add agent_social_publisher -- pnpm -C /home/ubuntu/dev/agent-social-publisher mcp
```

- Current high-level tools:
  - `open_platform_login_page`
  - `render_text_image_card`
  - `publish_text_image_post`
  - `publish_project_update_to_x`
  - `list_accounts`
  - `list_platform_readiness_plan`
  - `list_publish_jobs`
  - `cancel_publish_job`
  - `run_preflight_check`
  - `list_account_evidence`
  - `list_platform_capabilities`
  - `record_account_evidence`

- `publish_text_image_post` accepts explicit images.
- If no images are provided, it auto-generates a social card image and uses that asset for text-image publishing.
- `publish_project_update_to_x` is the preferred one-shot MCP path for X project updates because it composes the post text, renders the image card, and publishes in one tool call.
- `publish_text_image_post` currently has shared browser connector wiring for `x`, `xiaohongshu`, `douyin`, `weibo`, `xueqiu`, `baijiahao`, `wechat_official_account`, and `wechat_channels` text-image flows.
- `list_accounts` exposes persisted runtime account inventory.
- `list_platform_readiness_plan` exposes the exact next readiness step for each implemented platform and mode, including whether it needs login bootstrap, login verification, or a live proof.
- `list_publish_jobs` exposes recent job overviews with queue-facing action hints, due-state, and receipt summaries.
- `cancel_publish_job` is the safe backlog-hygiene path for queued or approval-gated jobs you do not want to execute yet.
- `run_preflight_check` exposes a repo-native readiness report over the runtime store, worker timer, shared desktop surface, queue pressure, active login sessions, and account-aware platform states.
- `run_preflight_check` also surfaces recent failed jobs and retryable failure IDs, so the next operator action can often be chosen without a separate `list_publish_jobs` call.
- `list_account_evidence` exposes persisted explicit runtime evidence for managed accounts.
- `list_platform_capabilities` now reflects account-aware readiness instead of only static schema support, including `implementedModes`, `authenticatedModes`, and `readyModes`.
- The lower-level shared draft lifecycle now supports `x` video through `create_draft`, `validate_publish_targets`, `publish_now`, and the worker path.
- The lower-level shared draft lifecycle now also supports `bilibili` video without a separate high-level tool.
- The lower-level shared draft lifecycle now also supports `tiktok` video without a separate high-level tool.
- The scheduled worker path is now serviceized via `com.ganxing.agent-social-publisher-worker.timer`, with repo-native install and status commands.

## X Browser Session

This repository uses a server-side persistent Chrome profile for X browser automation.

- Reuse this profile for X browser checks and publishing:
  - `/home/ubuntu/dev/agent-social-publisher/runtime/browsers/profiles/x/x-main`
- Do not use a local phone or laptop browser login if the goal is to preserve browser automation state on the server.
- The login must happen inside a browser that runs on the server.

### Preferred Interactive Login Path

Use the existing server desktop session when available.

1. The user opens the server desktop through noVNC or VNC.
2. Launch Chrome on the server desktop with the persistent X profile:

```bash
DISPLAY=:1 /usr/bin/google-chrome-stable \
  --user-data-dir=/home/ubuntu/dev/agent-social-publisher/runtime/browsers/profiles/x/x-main \
  --no-first-run \
  --no-default-browser-check \
  --password-store=basic \
  --disable-dev-shm-usage \
  --new-window \
  https://x.com/home
```

3. The user logs into X inside that server-side Chrome window.
4. Verify persistence by closing Chrome, reopening the same command, and confirming the window returns to `Home / X` instead of `Log in to X`.

### Fallback Login Path

If the shared desktop path is unavailable, use the helper scripts:

```bash
pnpm login:x
pnpm login:x:status
pnpm login:x:stop
pnpm services:desktop:status
```

These start a temporary noVNC session but still use the same persistent profile.

### Verification Notes

As of 2026-03-09 UTC, the `x-main` profile was verified to:

- contain saved `x.com` and `twitter.com` cookies
- reopen successfully to `Home / X`
- be suitable for reuse by the X browser connector

### Publishing Notes

- For real X publishing, prefer the server desktop session on `DISPLAY=:1`.
- Do not rely on headless mode for final X publish attempts.
- Use the wrapper:

```bash
pnpm publish:x:desktop --draft /absolute/path/to/draft.json
```

- Do not add proxy rotation or device spoofing logic as a default strategy.
- Prefer one stable server IP and one stable persistent profile.

### Safety Notes

- If Chrome says the profile is already in use, first confirm there is no live Chrome process using `x-main`.
- Only then remove stale singleton files:

```bash
rm -f /home/ubuntu/dev/agent-social-publisher/runtime/browsers/profiles/x/x-main/SingletonCookie
rm -f /home/ubuntu/dev/agent-social-publisher/runtime/browsers/profiles/x/x-main/SingletonLock
rm -f /home/ubuntu/dev/agent-social-publisher/runtime/browsers/profiles/x/x-main/SingletonSocket
```

## Xiaohongshu Browser Session

This repository now has a browser automation path for Xiaohongshu text-image publishing.

- Reuse this profile for Xiaohongshu browser checks and publishing:
  - `/home/ubuntu/dev/agent-social-publisher/runtime/browsers/profiles/xiaohongshu/xiaohongshu-main`
- The preferred login entry page is:
  - `https://creator.xiaohongshu.com/publish/publish?target=image`
- The shared desktop display is:
  - `DISPLAY=:1`

The preferred agent path is:

1. `open_platform_login_page` with `platform = "xiaohongshu"`
2. complete login inside the server-side browser
3. close the browser window for `xiaohongshu-main`
4. call `publish_text_image_post` with `platform = "xiaohongshu"`

## Douyin Browser Session

This repository now has a shared-path browser connector for Douyin text-image publishing.

- The preferred login entry page is:
  - `https://creator.douyin.com/creator-micro/content/upload`
- The shared desktop display is:
  - `DISPLAY=:1`
- Until a managed Douyin profile exists and has publish evidence, `/platforms` will show `douyin` as `implemented`, not `ready`.

The preferred agent path is:

1. `open_platform_login_page` with `platform = "douyin"`
2. complete login inside the server-side browser
3. close the browser window for `douyin-main`
4. call `publish_text_image_post` with `platform = "douyin"`

## Bilibili Browser Session

This repository now has a shared-path browser connector for Bilibili video publishing.

- The preferred login entry page is:
  - `https://member.bilibili.com/platform/upload/video/frame`
- The shared desktop display is:
  - `DISPLAY=:1`
- Until a managed Bilibili profile exists and has publish evidence, `/platforms` will show `bilibili` as `implemented`, not `ready`.

The preferred agent path is:

1. `open_platform_login_page` with `platform = "bilibili"`
2. complete login inside the server-side browser
3. close the browser window for `bilibili-main`
4. use the lower-level draft flow with a `video` target for `platform = "bilibili"`

## TikTok Browser Session

This repository now has a shared-path browser connector for TikTok video publishing.

- The preferred login entry page is:
  - `https://www.tiktok.com/tiktokstudio/upload?from=upload`
- The shared desktop display is:
  - `DISPLAY=:1`
- Until a managed TikTok profile exists and has publish evidence, `/platforms` will show `tiktok` as `implemented`, not `ready`.

The preferred agent path is:

1. `open_platform_login_page` with `platform = "tiktok"`
2. complete login inside the server-side browser
3. close the browser window for `tiktok-main`
4. use the lower-level draft flow with a `video` target for `platform = "tiktok"`

## Weibo Browser Session

This repository now has a shared-path browser connector for Weibo text-image publishing.

- The preferred login entry page is:
  - `https://weibo.com/u/0/home`
- The shared desktop display is:
  - `DISPLAY=:1`
- Until a managed Weibo profile exists and has publish evidence, `/platforms` will show `weibo` as `implemented`, not `ready`.

The preferred agent path is:

1. `open_platform_login_page` with `platform = "weibo"`
2. complete login inside the server-side browser
3. close the browser window for `weibo-main`
4. call `publish_text_image_post` with `platform = "weibo"`

## Xueqiu Browser Session

This repository now has a shared-path browser connector for Xueqiu text-image publishing.

- The preferred login entry page is:
  - `https://xueqiu.com/`
- The shared desktop display is:
  - `DISPLAY=:1`
- Until a managed Xueqiu profile exists and has publish evidence, `/platforms` will show `xueqiu` as `implemented`, not `ready`.

The preferred agent path is:

1. `open_platform_login_page` with `platform = "xueqiu"`
2. complete login inside the server-side browser
3. close the browser window for `xueqiu-main`
4. call `publish_text_image_post` with `platform = "xueqiu"`

## Baijiahao Browser Session

This repository now has a shared-path browser connector for Baijiahao text-image publishing.

- The preferred login entry page is:
  - `https://baijiahao.baidu.com/builder/rc/home`
- The shared desktop display is:
  - `DISPLAY=:1`
- Until a managed Baijiahao profile exists and has publish evidence, `/platforms` will show `baijiahao` as `implemented`, not `ready`.

The preferred agent path is:

1. `open_platform_login_page` with `platform = "baijiahao"`
2. complete login inside the server-side browser
3. close the browser window for `baijiahao-main`
4. call `publish_text_image_post` with `platform = "baijiahao"`

## WeChat Channels Browser Session

This repository now has a shared-path browser connector for WeChat Channels text-image publishing.

- The preferred login entry page is:
  - `https://channels.weixin.qq.com/platform/post/create`
- The shared desktop display is:
  - `DISPLAY=:1`
- Until a managed WeChat Channels profile exists and has publish evidence, `/platforms` will show `wechat_channels` as `implemented`, not `ready`.

The preferred agent path is:

1. `open_platform_login_page` with `platform = "wechat_channels"`
2. complete login inside the server-side browser
3. close the browser window for `wechat_channels-main`
4. call `publish_text_image_post` with `platform = "wechat_channels"`

## WeChat Official Account Browser Session

This repository now has a shared-path browser connector for WeChat Official Account text-image publishing.

- The preferred login entry page is:
  - `https://mp.weixin.qq.com/cgi-bin/appmsg?t=media/appmsg_edit_v2&isNew=1&lang=zh_CN`
- The shared desktop display is:
  - `DISPLAY=:1`
- Until a managed WeChat Official Account profile exists and has publish evidence, `/platforms` will show `wechat_official_account` as `implemented`, not `ready`.

The preferred agent path is:

1. `open_platform_login_page` with `platform = "wechat_official_account"`
2. complete login inside the server-side browser
3. close the browser window for `wechat_official_account-main`
4. call `publish_text_image_post` with `platform = "wechat_official_account"`

## Worker Operations

The queue worker is no longer just a manual development command.

- Low-level entrypoint:
  - `pnpm worker`
- Safe single-run wrapper:
  - `pnpm worker:once`
- Install the user timer:
  - `pnpm services:worker:install`
- Inspect service state:
  - `pnpm services:worker:status`

Operational notes:

- the timer runs once per minute through `systemd --user`
- `pnpm worker:once` uses a lock file to avoid overlapping worker drains
- enabling the timer can execute due queued jobs from the live SQLite store, so treat it as an operational change rather than a harmless dev convenience

## Runtime Readiness Evidence

The platform matrix is no longer blocked on connector existence, but some platforms still need explicit runtime proof.

- Use `record_account_evidence` after a managed browser profile is verified on the actual platform surface.
- Use `evidenceType = "login_verified"` when the profile reached the correct publish surface but no deliberate live publish was done yet.
- Use `evidenceType = "publish_verified"` only after a real publish-proof check exists for that account and mode.
- `/platforms` now distinguishes:
  - `implemented`: connector exists but no authenticated account is verified
  - `authenticated`: a managed account is verified on the runtime surface, but publish-ready evidence is not yet proven
  - `ready`: publish-ready evidence exists for at least one account and mode

Run `pnpm preflight` or MCP `run_preflight_check` before and after a live-proof session to confirm the worker, queue, login sessions, and readiness state all moved as expected.
Run `pnpm readiness-report` or MCP `list_platform_readiness_plan` when you need a direct per-platform answer to "what do we do next?" without reconstructing that logic from `/platforms`, `/accounts`, and evidence records by hand.
