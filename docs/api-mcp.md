# API And MCP Draft

## API Shape

The HTTP API should be low-level and stable.

Suggested resources:

- `POST /drafts`
- `PATCH /drafts/:id`
- `POST /jobs/validate`
- `POST /jobs/publish`
- `POST /jobs/schedule`
- `POST /jobs/:id/approve`
- `GET /jobs/:id`
- `GET /jobs/:id/receipt`
- `GET /platforms`
- `GET /accounts`

## MCP Tool Shape

The MCP surface should be high-level and agent-friendly.

Implemented tools:

- `open_platform_login_page`
- `render_text_image_card`
- `publish_text_image_post`
- `publish_project_update_to_x`
- `create_draft`
- `list_platform_capabilities`
- `validate_publish_targets`
- `publish_now`
- `approve_publish_job`
- `get_publish_status`
- `get_publish_receipt`

Planned tools:

- `update_draft`
- `schedule_publish`

## Tool Design Rules

- accept structured input only
- return normalized JSON only
- never return platform-specific raw blobs unless explicitly requested
- include `next_actions` when the request is incomplete
- include `requires_approval` when execution must pause
- publishing tools should support safe rehearsal paths such as `dryRun`
- browser-login tools should return reconnect details for the server desktop session
- text-image publishing should support both explicit images and generated card assets

## Example Agent Flow

1. `open_platform_login_page`
2. complete login in the server-side browser, then close that browser window
3. `publish_project_update_to_x` or `publish_text_image_post`

Alternative lower-level flow:

1. `create_draft`
2. `validate_publish_targets`
3. `publish_now`
4. `get_publish_receipt`

## Current Text-Image Rules

- `publish_text_image_post` accepts explicit image assets
- if no images are supplied, it auto-generates a social card image from the text and title
- `publish_project_update_to_x` is the first high-level workflow tool and wraps text composition, card rendering, and X text-image publishing in one call
- the current browser-based text-image connectors run on the server desktop display `:1`
- `publish_text_image_post` currently has real browser connectors for `x` and `xiaohongshu`
- the platform browser window must be closed before publish, because Chrome cannot reopen the same persistent profile while that profile is already in use

## Example Receipt Shape

```json
{
  "job_id": "job_123",
  "status": "published",
  "results": [
    {
      "platform": "x",
      "status": "published",
      "external_id": "1900123456789",
      "url": "https://x.com/example/status/1900123456789"
    }
  ],
  "audit_id": "audit_123"
}
```
