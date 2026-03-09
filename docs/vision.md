# Vision

## Product Definition

`agent-social-publisher` is a self-hosted publishing engine for AI agents.

Its job is not to think. Its job is to execute safely.

## Final Product Goals

The first non-negotiable product goals are:

1. automatically publish text-and-image content to all supported platforms
2. automatically publish video content to all supported platforms

Everything else is secondary to those two outcomes.

The agent decides intent:

- what to publish
- where to publish
- when to publish
- whether approval is required

The system handles:

- account routing
- schema validation
- platform capability checks
- queueing and scheduling
- publishing and retries
- receipts and audit logs

## Primary User

The primary user is an AI agent acting on behalf of a human.

Example flow:

1. A human sends a message from a phone.
2. An agent interprets the request.
3. The agent calls this project's API or MCP tools.
4. The system publishes and returns a structured result.

## Core Principles

- AI-first, not dashboard-first
- execution reliability over surface polish
- structured contracts over prompt conventions
- platform isolation over monolithic logic
- self-hosted by default

## Success Criteria

- a single natural-language request can become a validated publish job
- every publish action can be audited later
- connector failures do not corrupt global state
- platform-specific complexity stays out of the agent prompt
- the same content intent can fan out into platform-specific text/image or video jobs
