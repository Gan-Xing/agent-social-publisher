# Blockers

## Credentials And Live Verification

### Additional Platform Accounts

- Status: `blocked`
- Reason: real end-to-end login and publish verification for platforms beyond currently available server-side sessions requires user-provided accounts or prior authorized sessions.
- Affected platforms:
  - `douyin`
  - `bilibili`
  - `weibo`
  - `tiktok`
  - `baijiahao`
  - `wechat_official_account`
  - `wechat_channels`
  - `xueqiu`

### Autonomous Live Posting Safety

- Status: `partially_blocked`
- Reason: code paths can be prepared offline, but real publish verification should only use accounts and posting surfaces the user has already approved for autonomous use.

## Product Decisions

### Post-Phase-2 Platform Priority

- Status: `open`
- Reason: after the shared execution core is complete, the next platform should be selected based on business value, not engineering curiosity.

## Technical Decisions

### Worker Runtime Choice

- Status: `open`
- Reason: queue and scheduler work can start with a simple local worker, but a later move to a persistent job system may change operational tradeoffs.
