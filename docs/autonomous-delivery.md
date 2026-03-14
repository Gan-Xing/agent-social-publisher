# Autonomous Delivery Mode

## Purpose

This repository needs a mode where the agent can keep moving the project forward while the user is away.

The target is not an infinite unattended daemon. The target is controlled autonomous delivery:

- multiple linked iterations in one session
- no constant user prompting
- clear stop conditions
- visible state for the next session

## Why A Single-Function Loop Is Too Small

A narrow feature loop underuses the agent and over-focuses on local completion.

This project needs a broader system that can:

- choose among several high-value candidates
- finish a coherent batch of related work
- skip credential-blocked tasks
- stop before falling into low-value polishing

## Core Model

Autonomous delivery has four layers.

### 1. North Star

Use [delivery-plan.md](/home/ubuntu/dev/agent-social-publisher/docs/delivery-plan.md) to decide which phase matters now.

This is the strategic boundary.

### 2. Iteration Primitive

Use [improvement-loop.md](/home/ubuntu/dev/agent-social-publisher/docs/improvement-loop.md) for the per-iteration mechanics.

This is the local execution loop.

### 3. Persistent State

Use `ops/autonomy/` to persist what the next session should know without rereading the whole repo.

This is the memory surface inside the repository.

### 4. Mechanical Helper

Use `scripts/create-autonomy-checkpoint.sh` to create a checkpoint note.

This is only a recorder, not a decision-maker.

## Session Shape

An autonomous session should work as a batch, not a single step.

### Batch Rules

- Pick one phase-level objective.
- Complete one primary task.
- Optionally complete up to two adjacent tasks if they share the same bottleneck.
- Stop when the remaining work becomes blocked, speculative, or mostly polish.

### Good Example

For the current repository state, one valid autonomous batch is:

1. make `publish_now` execute real connectors
2. persist real receipt and failure details
3. align the high-level MCP publishing tools with the same shared path

That is a coherent batch because all three tasks close the same delivery gap.

### Bad Example

This is not a good autonomous batch:

1. tweak social card themes
2. rename connector interfaces
3. add a half-finished new platform
4. reorganize folders

That mixes unrelated work and increases surface area without closing a real product gap.

## Work Classes

Every candidate should fit one of these classes.

### Ship

Work that makes a missing delivery path real.

### Harden

Work that reduces failure risk in a recently shipped path.

### Align

Work that removes drift between docs, API, MCP, storage, and runtime behavior.

### Prepare

Work that reduces future implementation cost without pretending the blocked feature is done.

### Defer

Work that is nice to have but not justified now.

## Offline-First Task Selection

When the user is asleep or unavailable, prefer tasks that can be completed without new credentials, manual approvals, or platform logins.

### Good Offline Work

- shared publish lifecycle implementation
- storage schema changes
- receipt normalization
- queue and scheduler foundations
- account inventory modeling
- unit and integration tests
- docs and implementation alignment
- connector scaffolding behind feature flags

### Blocked Work

- real login setup for a platform that has no server-side account session
- live publish verification on an account that the user has not authorized for autonomous use
- product decisions that change scope or platform priorities

Blocked work should be written into `ops/autonomy/blockers.md`, not silently skipped and not falsely marked complete.

## Autonomy Budget

Autonomy should be broad, but it still needs limits.

### Default Limits For One Session

- one phase-level objective
- one major cross-cutting change set
- up to two adjacent follow-up tasks
- stop after two meaningful blockers in the same direction
- stop when the next candidate is mostly cleanup or elegance

This is wide enough to make real progress and narrow enough to avoid uncontrolled wandering.

## Stop Logic

Stop the session when any of these becomes true:

- the current batch objective is complete
- the next task requires credentials or approvals that are not available
- the next task would start a new phase prematurely
- the next task scores as local optimization rather than delivery leverage
- verification confidence drops below a reasonable threshold

## Persistent State In The Repo

The repository should carry its own autonomy state:

- `ops/autonomy/backlog.md`: current candidate queue
- `ops/autonomy/blockers.md`: known blockers
- `ops/autonomy/checkpoints/`: timestamped session notes
- `ops/autonomy/README.md`: operating rules for this folder

This is better than relying on ad hoc chat memory because the next agent session can recover context from the repo itself.

## Recommended Practice

The best practice for this project is not "script or markdown". It is both, with strict boundaries:

- Markdown holds strategy, backlog, blockers, and stop rules.
- The script creates structured checkpoints and captures repo state.
- The agent still makes the decision about what to do next.

## Current Recommendation

For `agent-social-publisher`, autonomous sessions should default to Phase 1 work until the shared publish path is real.

Do not spend unattended sessions expanding the platform matrix before the common execution core is finished.
