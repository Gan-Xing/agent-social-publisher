# Operator Workbench Plan

## Purpose

This document reframes the frontend plan around the user's actual operating needs.

The goal is not to build a traditional social dashboard.
The goal is to add a thin operator workbench on top of the existing execution engine so the operator can:

- upload large source videos directly to the server
- store text ideas and drafts in one place
- preview shared and platform-specific publish parameters
- select multiple platforms and send one piece of content through the shared draft/job lifecycle
- inspect records, status, and receipts from one unified view

This matches the repository's existing API-first execution model and avoids creating a second publishing system beside the current draft/job engine.

## Independent Judgment

The user's direction is mostly correct.

The core product really should start from:

- large media upload
- unified content records
- parameter preview before publish
- multi-platform dispatch from one place

That is a sound foundation.

However, the original framing is still slightly too narrow in three places:

### 1. It Describes A Page More Than A Product Surface

The right thing to build is not just a frontend page.
It is a small operator control plane.

If it is treated only as an upload page, it will quickly become fragmented once the system grows to include:

- publishing history
- retries
- scheduling
- comments
- derived media
- account readiness

### 2. It Needs A Canonical Content Object

If the system only stores:

- uploaded videos
- raw ideas
- transient publish drafts

then it will become hard to answer:

- which video belongs to which post
- which idea became which publishable content
- which exact content version was sent to which platform

Best practice is to think in this chain:

- `Asset -> Idea -> Content -> Dispatch -> Job -> Receipt`

For V1, the current draft model can still serve as the content record to avoid overbuilding.
But the architecture should already assume that this is the real product shape.

### 3. Publish Must Snapshot Parameters

This is the biggest missing piece in the original framing.

If the operator edits a draft after a publish attempt, the system must still know:

- what exact parameters were used at publish time
- what exact platform targets were selected
- what exact Bilibili/X/etc platform options were sent

So best practice is:

- editable content remains editable
- publish-time parameters are frozen into a dispatch snapshot
- jobs and receipts always point to that frozen snapshot, not to a later-mutated draft

## Why This Exists

### 1. Large Media Upload Is Blocked In Chat

Telegram is useful for intent capture, but it is not a reliable path for uploading large source videos.

The workbench must provide a direct browser upload path to the server for:

- 100 MB to multi-GB source videos
- cover images
- future derived assets such as subtitled or dubbed exports

### 2. Unified Content Management

Text and video should both become managed content records before they are published.

This means:

- content can be created through the web UI
- content can also be created by an agent through API or MCP
- unpublished content stays in the system as a draft
- published content remains visible with platform-by-platform results

### 3. One Operating Surface For Self-Media Work

The real product value is operational unification.

The operator should not need to log into every external platform just to remember:

- what content exists
- which idea became which post
- what was already published
- what failed
- which platforms are ready

Publishing is the first operation.
Comment ingestion and reply handling can be added later on the same model.

## Product Principle

Build a thin operator console, not a heavy dashboard.

The frontend should sit inside this repository as a focused control surface for the existing API and job system.

It should not bypass:

- `POST /drafts`
- `POST /jobs/validate`
- `POST /jobs/publish`
- `POST /jobs/schedule`
- `GET /jobs`
- `GET /jobs/:id/receipt`

The existing backend already owns validation, job state, receipts, readiness, retries, and queue semantics.
The web UI should reuse that.

## Best-Practice Product Boundaries

To keep the project correct, the workbench should be split into bounded capabilities.

### Capability 1: Asset Library

Owns:

- large file upload
- media metadata
- original assets
- future derived assets

This is not the publish queue.

### Capability 2: Content Library

Owns:

- ideas
- editable content
- tags
- source references to assets

This is not the execution engine.

### Capability 3: Dispatch Control

Owns:

- target platform selection
- parameter preview
- per-platform advanced parameters
- confirmation before publish

This is the bridge into the existing draft/job system.

### Capability 4: Execution Monitoring

Owns:

- job state
- receipts
- failures
- retries
- cancel

This already exists in the backend and should not be duplicated in the frontend.

### Capability 5: Engagement

Owns:

- comments
- replies
- inbox-like operations

This should be a later bounded context.
It should not be part of V1.

## Recommended Implementation Shape

### Repository Placement

Add a new app:

- `apps/web`

### Stack

Recommended stack:

- React
- Vite
- TypeScript
- TanStack Query
- React Hook Form
- Tailwind CSS
- Uppy for uploads

Why not Next.js first:

- this repo already has a standalone HTTP API
- SSR is not important for an authenticated operator console
- Vite keeps the frontend thin and aligned with the current API-first architecture

## Core Domain Model

The workbench should introduce three operator-facing records and reuse the existing fourth record.

### 1. Media Asset

Represents an uploaded file on the server.

Fields:

- `id`
- `kind` (`video`, `image`, later `audio`)
- `originalPath`
- `coverPath`
- `mimeType`
- `sizeBytes`
- `durationSec`
- `sha256`
- `createdAt`
- `source` (`upload`, `generated`, `agent`)

### 2. Idea Entry

Represents a reusable content thought before it becomes a publish draft.

Fields:

- `id`
- `sourceDate`
- `title`
- `text`
- `tags`
- `linkedMediaAssetIds`
- `source` (`manual`, `telegram`, later other sources)
- `createdAt`

### 3. Content Draft

Represents the operator-ready draft that can still be edited before publishing.

It should map directly to the current draft model and extend it with operator-facing metadata such as source asset and source idea references.

Best-practice note:

conceptually this record is the canonical `Content` object.
For V1, it can reuse the current draft storage model.
Do not introduce a second competing content table until the operator workflow proves the extra split is necessary.

### 4. Publish Job

Reuse the existing job model.
The frontend should never invent a second publish queue.

### 5. Dispatch Snapshot

This is the missing product record that the current backend should eventually expose even if the first UI iteration hides it.

It represents:

- one content version
- one selected target set
- one parameter set at the moment of publish

If this is not preserved, later edits will make historical receipts ambiguous.

## Storage Rules

### Upload Path

Do not let the frontend write raw server paths into drafts.

The server should store uploads in a fixed managed location such as:

- `runtime/media/originals/YYYY/MM/DD/...`

Recommended write pattern:

- stream upload to temp path
- compute hash
- move to managed final path
- persist a `MediaAsset`
- return `assetId`

The frontend should only use `assetId`.

### Upload Protocol

For large media, best practice is resumable or chunked upload.

That means V1 should prefer:

- `Uppy`
- `Tus` or an equivalent chunked upload path

instead of a naive single-request multipart upload.

Reason:

- multi-GB uploads will fail more often on unstable networks
- browser refreshes or network drops should not force the operator to restart from zero

If `Tus` is too large for the very first slice, a staged upload endpoint is still acceptable, but the design should leave room for resumable upload quickly.

### Asset Processing

Even before real editing exists, the server should analyze uploaded media.

Minimum best-practice metadata extraction:

- duration
- width and height
- codec
- size
- hash
- poster frame or thumbnail

This allows the operator to preview and validate assets before publish.

### Future Derivatives

Keep room for later derived outputs:

- captioned video
- dubbed video
- trimmed variant
- social-card cover

These should become additional managed assets rather than replacing the original upload.

## V1 Scope

V1 should solve only four problems.

### 1. Upload Source Videos

The operator can upload large videos directly in the browser.

### 2. Store Text Ideas

The operator or agent can create text records that remain visible in a unified library before publishing.

### 3. Preview Platform Parameters

Before publish, the operator can inspect:

- shared parameters
- platform-specific parameters
- which selected targets are actually `ready`

### 4. Publish One Draft To Multiple Platforms

The operator can choose multiple platforms for one content item and push them through the shared execution flow in one action.

### Hidden V1 Requirement: Platform Readiness Awareness

This should be treated as part of V1 even if the operator does not explicitly ask for it every time.

The workbench must not present all platforms as equally publishable.

It must reflect the current backend truth:

- `ready`
- `authenticated`
- `implemented`
- `planned`

Otherwise the UI will create false confidence and more failed jobs.

## Explicit Non-Goals For V1

Do not build these yet:

- comment ingestion
- comment reply UI
- analytics dashboard
- performance BI
- full asset editing pipeline
- subtitle editor
- dubbing studio
- internal video timeline editor
- multi-user permissions

## Primary Page Structure

The main UI should be a three-column workbench.

### Left Column: Source Library

Tabs:

- `Videos`
- `Ideas`
- later `Drafts`

Capabilities:

- date filter
- search
- recent uploads
- recent ideas
- select a video or an idea and load it into the compose area

### Center Column: Compose

Shows the editable content object.

Fields:

- title
- text / description
- tags
- selected media
- cover preview
- media metadata

The center column should feel like an editor, not like a form dump.

It should also display source lineage:

- source idea
- source media
- latest publish state

That lineage is part of the operator value.

### Right Column: Dispatch

Shows platform selection and publish controls.

Capabilities:

- multi-select platforms
- show readiness state from `/platforms`
- choose account per platform when multiple accounts exist
- show shared publish summary
- open per-platform advanced parameter drawers
- validate before publish
- publish now or schedule

Best-practice note:

this should be a platform matrix, not a generic checkbox list.

Each selected target should show:

- platform name
- mode
- account
- readiness state
- warnings
- expandable advanced parameters

## Parameter Preview Model

This is the most important UX rule for V1.

The operator should see two layers of parameters:

### Shared Parameters

Apply to the whole content item.

Examples:

- title
- text
- tags
- selected video
- cover
- approval policy

### Platform-Specific Parameters

Only appear when relevant.

Examples:

- `bilibili.video`
  - `tid`
  - `copyright`
  - `source`
  - `dynamic`
  - `subtitleOpen`
  - `subtitleLan`
  - `nativeScheduledFor`
- future platforms can add their own advanced panels later

Parameter preview should show both:

- the raw editable fields
- the normalized payload summary that will be sent into the shared draft/job lifecycle

That second layer matters because platform mappings are not always one-to-one.

The default UI should stay simple.
Advanced platform fields should stay collapsed until the operator expands them.

## Recommended UX Flow

The default V1 workflow should be:

1. upload a source video or select an existing uploaded video
2. optionally select an idea from a specific day
3. compose or adjust title, text, and tags
4. choose target platforms
5. review per-platform advanced parameters
6. run validation
7. confirm and publish now, or schedule
8. watch the resulting job and normalized receipt

## Revised Data Flow

The correct V1 data flow is:

1. upload asset
2. server analyzes asset and stores metadata
3. operator or agent creates idea
4. operator combines asset and idea into editable content
5. operator selects targets and reviews parameters
6. system freezes a dispatch snapshot
7. system executes through the existing draft/job pipeline
8. receipts are attached back to the content record and job history

This is stricter than the original framing, but it avoids later ambiguity.

## Backend Additions Needed

The current API already covers drafts, jobs, readiness, and receipts.
V1 mainly needs content-ingestion endpoints.

### Required Additions

- `POST /media/upload`
- `GET /media`
- `GET /media/:id`
- `POST /ideas`
- `GET /ideas`
- `GET /drafts/:id`
- `PATCH /drafts/:id`

### Optional But Useful

- `POST /drafts/:id/preview`
- `GET /drafts`
- `POST /dispatches`
- `GET /dispatches/:id`

If dispatch snapshot records are not built in the first backend slice, they should at least be represented logically inside the draft/job handoff.

## Integration Rules

### Rule 1

The web UI must not publish directly through per-platform connectors.

It must always use the shared draft/job lifecycle.

### Rule 2

The UI must not expose raw profile or local filesystem complexity to the operator.

### Rule 3

The UI should disable or warn on platforms that are only:

- `implemented`
- `authenticated`

Only `ready` targets should be treated as safe one-click publish targets.

### Rule 4

The same content item must be able to show:

- source asset
- source idea
- draft state
- publish jobs
- final per-platform receipts

This unified traceability is part of the product value.

### Rule 5

The workbench should stay operator-first, not agent-only and not human-only.

That means:

- the operator can create content in the UI
- the agent can create content through API
- both paths land in the same records

This is essential for your Telegram-driven workflow.

## Recommended Navigation

Keep the app small.

Suggested routes:

- `/workbench`
- `/assets`
- `/jobs`
- `/readiness`

The default landing route should be `/workbench`.

## What Should Stay Deferred Even If It Sounds Tempting

These are common traps and should stay deferred:

- per-platform comment inbox
- auto-generated analytics
- cross-platform content calendar views with drag-and-drop complexity
- in-browser timeline video editing
- full DAM taxonomy and folder system
- per-platform audience segmentation

Those things are not wrong.
They are just not the correct first move for this repository.

## Visual Direction

This should look like an operator studio, not a spreadsheet-heavy admin panel.

Recommended visual direction:

- light mode first
- large, block-based panels
- left-side timeline/date browsing
- center editor focus
- right-side dispatch rail
- strong publish CTA
- visible state chips for `draft`, `validated`, `queued`, `published`, `failed`

## Delivery Plan

### Phase A: Content Ingestion Foundation

Build:

- media upload
- idea storage
- asset and idea listing
- media metadata extraction

Done when:

- large videos can be uploaded directly from browser to server
- ideas can be created and retrieved by date
- uploaded assets have enough metadata to be safely previewed and dispatched

### Phase B: Operator Workbench V1

Build:

- three-column workbench
- shared draft creation
- parameter preview
- multi-platform target selection
- readiness-aware target matrix

Done when:

- the operator can prepare one draft from uploaded media and/or an idea
- the operator can inspect parameters before publish
- the operator can clearly see which selected targets are truly publishable now

### Phase C: Dispatch And Status

Build:

- validate
- publish now
- schedule
- receipt view
- recent jobs
- dispatch snapshot or equivalent frozen publish payload view

Done when:

- the operator can send one draft to multiple platforms and inspect normalized results
- the operator can later understand exactly what was sent when a receipt is reviewed

## Immediate Recommendation

Do not start with comments, analytics, or editing tools.

The best immediate next step is:

1. define `MediaAsset` and `IdeaEntry`
2. add upload and listing endpoints
3. build `apps/web` as a thin operator workbench
4. wire it into the existing draft/job lifecycle

That is the smallest slice that solves the user's real operating problem without diluting the current execution engine.
