# packages/connectors

Per-platform adapters live here.

Suggested structure:

- `x/`
- `tiktok/`
- `douyin/`
- `xiaohongshu/`
- `bilibili/`
- `wechat/`

Each connector should expose:

- capabilities
- validation
- publish
- normalize receipt
