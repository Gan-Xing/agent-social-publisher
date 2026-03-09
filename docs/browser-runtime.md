# Browser Runtime

## Problem Statement

Existing self-hosted publishing projects usually fail in one of two ways:

1. each platform starts its own browser process and downloads its own runtime
2. login state is reduced to cookie or storage snapshots and expires too often

For this project, browser connectors must feel like a stable runtime, not a pile of scripts.

## Findings From Reference Projects

### social-auto-upload

Useful ideas:

- supports a configurable local Chrome path
- stores per-account Playwright `storage_state`

Weak points:

- each platform launches its own browser flow
- different platforms may even use different browser engines
- login state is mostly persisted as storage snapshots, not full persistent profiles
- there is no clear shared browser manager or profile leasing model

### MultiPost-Extension

Useful ideas:

- it reuses the user's real browser instead of downloading its own
- it naturally inherits the browser's login state
- it is closer to the ideal for platforms that resist headless automation

Weak points:

- it depends on a human browser environment being alive
- it is better as a bridge layer than as the whole backend runtime

### Postiz

Useful ideas:

- extension-assisted cookie extraction can simplify account connection
- background refresh can keep integrations alive longer

Weak points:

- extracting cookies to the backend is still weaker than using a persistent browser profile
- sessions may still expire and require reconnects

## Design Decision

We should support two browser-backed modes.

### Mode A: Extension Bridge

Use when:

- the platform is hostile to pure headless automation
- the user already has a stable logged-in browser
- we want to avoid repeated logins and browser downloads entirely

Properties:

- reuses the user's installed Chrome or Edge
- reuses the user's real profile and session
- ideal for local or desktop-assisted publishing

### Mode B: Managed Persistent Browser

Use when:

- the job must run on a server
- scheduled publishing must work without a human browser open
- we still want persistent login state

Properties:

- one configured browser binary for all connectors
- one persistent `userDataDir` root managed by the system
- one logical profile per `platform + account`
- one browser runtime manager that leases tabs or contexts safely

## What We Should Not Do

- do not launch a fresh browser for every connector in isolation
- do not rely only on Playwright `storage_state` JSON files
- do not allow each platform to choose its own browser binary without control
- do not mix multiple accounts into one unmanaged profile directory

## Minimum Runtime Contract

Every browser connector should receive:

- `browserExecutablePath`
- `browserChannel`
- `profileRoot`
- `profileId`
- `headless`
- `proxyProfile`
- `extensionMode`

## Environment Variables

The shared runtime should be configured centrally:

- `ASP_BROWSER_EXECUTABLE_PATH`
- `ASP_BROWSER_CHANNEL`
- `ASP_BROWSER_ENGINE`
- `ASP_BROWSER_HEADLESS`
- `ASP_BROWSER_PROFILE_ROOT`
- `ASP_BROWSER_RUNTIME_MODE`
- `ASP_BROWSER_PROXY_PROFILE`
- `ASP_BROWSER_CONNECT_TIMEOUT_MS`
- `ASP_BROWSER_LAUNCH_ARGS`
- `ASP_BROWSER_EXTENSION_ID`

Connector-specific safety switches:

- `ASP_X_BROWSER_ENABLE_SUBMIT`
- `ASP_X_BROWSER_COMPOSER_TIMEOUT_MS`
- `ASP_X_BROWSER_UPLOAD_TIMEOUT_MS`

## Recommended Storage Layout

```text
runtime/
  browsers/
    profiles/
      x/
        account-main/
      xiaohongshu/
        account-main/
      douyin/
        account-main/
```

This is better than random cookie JSON files because the browser can keep:

- cookies
- local storage
- service worker state
- platform-specific hidden auth state

## Initial Implementation Direction

For V0:

- prefer one Chromium-based system browser path
- auto-detect a system Chrome path when possible
- avoid Playwright-managed browser downloads by default
- implement a `BrowserManager` in the core runtime
- use persistent profiles for browser automation connectors
- add extension bridge support later for platforms where direct automation is unstable

## Login Bootstrap

Browser-backed connectors need a repeatable way to log in once against the managed persistent profile.

Current X flow:

- `pnpm login:x` starts a temporary headful Chrome session inside a virtual display
- the session is exposed through noVNC
- the browser uses the same managed profile directory as the connector:
  - `runtime/browsers/profiles/x/x-main`
- after login succeeds, stop the temporary session with `pnpm login:x:stop`

This is better than ad hoc cookie export because the browser keeps the full persistent profile that later scheduled jobs can reuse.

## Verified X Workflow

The X browser path has been verified with the shared profile:

- profile path:
  - `runtime/browsers/profiles/x/x-main`
- successful interactive login was completed inside a server-side Chrome window
- after closing Chrome and reopening the same profile, the page returned to `Home / X`

Preferred manual reopen command on the server desktop:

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

If the profile was not shut down cleanly and Chrome reports a lock, clear the stale singleton files only after confirming no live Chrome process still uses `x-main`.

## X-Specific Implication

X should support:

- `x-api-connector`
- `x-browser-connector`

The browser connector should use the shared runtime rules above, not ad hoc DOM scripts with isolated browser launches.
