# Reference Projects

These repositories are cloned locally into `/home/ubuntu/dev` so the code can be studied directly while building connectors and the publish core.

## Cloned Repositories

### social-auto-upload

- Local path: [social-auto-upload](/home/ubuntu/dev/social-auto-upload)
- Remote: `https://github.com/dreammis/social-auto-upload.git`
- License: `not clearly declared at the repo root during initial review`
- Best for:
  - browser automation upload flows
  - Chinese short-video platform handling
  - cookie-based account sessions
  - media upload orchestration
- Current value:
  - strongest direct reference for video publishing flows
  - especially useful for `Douyin`, `Bilibili`, `Xiaohongshu`, `WeChat Channels`, `Baijiahao`, and `TikTok`
  - treat as an implementation reference unless license terms are clarified

### MultiPost-Extension

- Local path: [MultiPost-Extension](/home/ubuntu/dev/MultiPost-Extension)
- Remote: `https://github.com/leaperone/MultiPost-Extension.git`
- License: `Apache-2.0`
- Best for:
  - browser-extension bridge design
  - multi-platform composition UX
  - local-first publishing assistance
- Current value:
  - strong reference for a connector that hands off work to a browser extension instead of pure headless automation

### postiz-app

- Local path: [postiz-app](/home/ubuntu/dev/postiz-app)
- Remote: `https://github.com/gitroomhq/postiz-app.git`
- License: `AGPL-3.0`
- Best for:
  - content scheduling models
  - social account abstractions
  - queue and calendar concepts
- Current value:
  - reference product architecture only
  - do not directly merge code into the core without careful license review

### mixpost

- Local path: [mixpost](/home/ubuntu/dev/mixpost)
- Remote: `https://github.com/inovector/mixpost.git`
- License: `MIT`
- Best for:
  - self-hosted publishing product structure
  - account, draft, and campaign models
  - operational admin concepts
- Current value:
  - reference for clean product boundaries and workflow structure

## How We Should Use Them

- study connector patterns, not copy-paste large subsystems
- isolate platform-specific logic behind our own connector contracts
- keep our own API, MCP tools, schemas, and job state model independent
- treat AGPL code as architecture inspiration unless we intentionally accept AGPL obligations
