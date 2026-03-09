# X Operations

## Current Publishing Path

For X, the reliable publishing path is:

- server-side Chrome
- persistent profile:
  - `runtime/browsers/profiles/x/x-main`
- real X display session:
  - default `DISPLAY=:1`
- text-and-image publish through the browser connector

This path was verified on 2026-03-09 UTC.

## What To Use

Preferred login and publish workflow:

1. Open the server desktop over noVNC or VNC.
2. Log into X inside the server-side Chrome window that uses `x-main`.
3. Close the remote desktop client when you are done if you want.
4. Keep reusing the same server profile for later publishing jobs.

Preferred publish command:

```bash
pnpm publish:x:desktop --draft /absolute/path/to/draft.json
```

This wrapper forces:

- `DISPLAY=:1`
- `ASP_BROWSER_HEADLESS=false`

That avoids the X headless path, which was observed to be unreliable.

## Persistent Desktop Services

The desktop stack can be installed as `systemd --user` services:

```bash
pnpm services:desktop:install
```

This installs and enables:

- `com.ganxing.agent-social-publisher-vnc.service`
- `com.ganxing.agent-social-publisher-novnc.service`

Default ports:

- VNC server:
  - `127.0.0.1:5901`
- noVNC web client:
  - `127.0.0.1:6080`

## Remote Desktop

The remote desktop session is only a control surface.

- If you close the noVNC viewer on your Mac, the saved X login state is still on the server.
- If you close the server-side Chrome window, the cookies and local browser state remain on disk in `x-main`.
- The session remains reusable until X invalidates it.

## IP And Risk

Do not treat this as a stealth project.

Recommended:

- use one stable server IP
- keep account geography, browser, and session behavior consistent
- reuse the same persistent profile
- keep publishing frequency conservative

Not recommended:

- rotating proxies
- changing egress IPs frequently
- trying to spoof device identity every run
- relying on headless mode for X publishing

Frequent IP changes or inconsistent login geography are more likely to trigger extra verification or suspicious-session handling.

## Images

Text-and-image posting is already supported.

Current flow:

1. generate a card image
2. create a draft JSON with `mode: "text_image"`
3. publish through the X browser connector

Commands:

```bash
pnpm render:card --spec /absolute/path/to/card-spec.json
pnpm publish:x:desktop --draft /absolute/path/to/draft.json
```

## Known Constraint

X in headless browser mode can degrade into an unreliable state. In this project, real publishing should use a live X display session instead of pure headless automation.
