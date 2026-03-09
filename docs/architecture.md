# Architecture

## Overview

The system should be split into stable layers:

1. `apps/api`
   Accepts structured requests from services, webhooks, and internal tools.

2. `apps/mcp-server`
   Exposes high-level tools to agent runtimes such as Codex.

3. `packages/core`
   Owns the publish lifecycle, approvals, validation, policies, and state transitions.

4. `packages/connectors`
   One connector per platform. Each connector hides API or browser-automation details.

5. `packages/schemas`
   Shared schemas for requests, responses, job events, and receipts.

## Runtime Components

- API server
- MCP server
- job queue / scheduler
- worker pool
- persistent store
- asset store
- connector sessions
- browser runtime manager

## Publish Lifecycle

Suggested job states:

- `draft`
- `validated`
- `awaiting_approval`
- `queued`
- `running`
- `published`
- `partial_failure`
- `failed`
- `cancelled`

## Connector Model

Each connector should implement the same core contract:

- declare capabilities
- validate a publish request
- execute publish
- return a normalized receipt
- expose retry semantics

Connector classes:

- official API connector
- browser automation connector
- extension bridge connector

## Browser Runtime Principles

Browser-based connectors must not each invent their own browser lifecycle.

Required rules:

- use one shared browser runtime manager
- support a single configured system browser path
- prefer persistent profiles over cookie-only snapshots
- allow extension bridge mode for connectors that work better inside a real user browser
- keep session storage isolated per account and platform

The main reason is reliability:

- repeated browser downloads waste space and time
- cookie-only login state expires too often
- fresh ephemeral contexts forget important auth state
- uncontrolled parallel launches corrupt profiles and make debugging harder

## Safety Model

High-risk actions should support:

- `dry_run`
- `requires_approval`
- `idempotency_key`
- `operator_note`

## Storage Model

Minimum persisted entities:

- accounts
- drafts
- jobs
- assets
- approvals
- receipts
- audit logs

## Why MCP Sits On Top

MCP is the agent-facing tool layer, not the business core.

The order is:

- core logic first
- API second
- MCP as the AI-friendly surface over the same core
