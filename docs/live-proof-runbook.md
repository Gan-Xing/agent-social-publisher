# Live Proof Runbook

Use this when a platform connector is already `implemented`, but the runtime still needs evidence before it should be treated as `ready`.

## 1. Run Preflight

Start with:

```bash
pnpm preflight
```

or:

```bash
curl http://127.0.0.1:8787/preflight
```

This reports:

- worker timer health
- queued and due job pressure
- active temporary login sessions
- account inventory state
- platforms that are still only `implemented` or `authenticated`

## 2. Verify A Managed Login Surface

When you are ready to touch a real platform:

1. open the server-side browser with `open_platform_login_page`
2. log in on the actual managed profile
3. close that browser window when done

At this point, record login evidence:

```json
{
  "platform": "tiktok",
  "accountId": "main",
  "mode": "video",
  "evidenceType": "login_verified"
}
```

Use either:

- API: `POST /account-evidence`
- MCP: `record_account_evidence`

Expected result:

- account status becomes `authenticated`
- `/platforms` shows `supportState = "authenticated"`

## 3. Run A Deliberate Live Publish Proof

Only after the login surface is verified:

1. prepare a safe draft for the exact mode you want to prove
2. publish once through the shared lifecycle
3. confirm the normalized receipt and destination URL

Then record publish evidence:

```json
{
  "platform": "tiktok",
  "accountId": "main",
  "mode": "video",
  "evidenceType": "publish_verified",
  "url": "https://www.tiktok.com/@example/video/1234567890"
}
```

Expected result:

- account status becomes `ready`
- `/platforms` shows `supportState = "ready"`
- the mode appears under `readyModes`

## 4. Re-Run Preflight

Run `pnpm preflight` again.

Healthy signs:

- worker timer is active, or there are no due queued jobs
- no stale temporary login sessions are left behind
- the target platform is no longer stuck at `implemented`
- the target platform is `authenticated` or `ready`

## 5. Promotion Rules

- `implemented`: connector exists, but no authenticated account is verified
- `authenticated`: managed login is verified, but live publish proof is not yet recorded
- `ready`: publish-proof evidence exists for at least one account and mode

Do not mark a platform `ready` by guesswork. Use real publish proof or a normalized publish receipt.
