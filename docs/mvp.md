# MVP

## Goal

Build the smallest useful system that an agent can call from a phone-driven workflow.

## Platforms For V0

- X
- Xiaohongshu
- Douyin
- Bilibili
- Weibo

Reason:

- enough surface area to prove the connector model
- mixes international and Chinese platforms
- mixes text-first and media-first posting
- includes both likely API-first and browser-automation-first connectors

## Required Capabilities

- create draft
- attach media metadata
- validate target platforms
- support text-and-image publish
- support video publish
- publish now
- schedule publish
- request approval
- fetch job status
- fetch publish receipt

## Deferred

- analytics dashboard
- content ideation
- comment management
- inbox / CRM
- cross-platform thread generation
- full template library

## Delivery Order

1. schemas and publish job state machine
2. API service with draft and job endpoints
3. MCP tools for agent invocation
4. one official API connector
5. one browser automation connector
6. approval flow
7. scheduling and retries

## Exit Criteria

The MVP is done when:

- an agent can create a draft through MCP
- the system validates whether each target is publishable
- the system can publish to at least two platforms
- the agent receives a normalized receipt with URLs and status
