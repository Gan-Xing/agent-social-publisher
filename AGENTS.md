# AGENTS.md

## MCP Server

This repository exposes a global Codex MCP server named `agent_social_publisher`.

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

- `publish_text_image_post` accepts explicit images.
- If no images are provided, it auto-generates a social card image and uses that asset for text-image publishing.
- `publish_project_update_to_x` is the preferred one-shot MCP path for X project updates because it composes the post text, renders the image card, and publishes in one tool call.
- `publish_text_image_post` currently has real browser connector wiring for `x` and `xiaohongshu`.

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
