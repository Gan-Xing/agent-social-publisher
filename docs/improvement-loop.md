# Improvement Loop

## Goal

Use a repeatable loop that keeps improving the project without drifting into low-value local optimization.

This loop is intentionally not an autonomous infinite script. The hard part is choosing the right next slice, not repeatedly running commands.

For multi-iteration unattended work, use [autonomous-delivery.md](/home/ubuntu/dev/agent-social-publisher/docs/autonomous-delivery.md) on top of this loop. This document remains the single-iteration primitive.

## Default Practice

Use this document as the control plane.

- Use Markdown to define priorities, guardrails, and stop conditions.
- Use scripts only for repeatable mechanics such as tests, sample runs, or checkpoint generation.
- Do not let a script choose the next engineering objective on its own.

## Loop Inputs

Each iteration should start from current evidence, not from habit.

- current user request
- current delivery phase
- repo status and recent changes
- failing tests or runtime failures
- docs and implementation drift
- blocked publish paths
- operational pain in the current happy path

## Candidate Scoring

Score each candidate quickly before doing work.

- User-path impact: `0-3`
- Shared architectural leverage: `0-3`
- Reliability or risk reduction: `0-2`
- Cost to deliver this iteration: `0-3`, where lower cost is better
- Rabbit-hole penalty: `0-3`

Use this formula:

`priority = impact + leverage + risk_reduction - cost - rabbit_hole_penalty`

Do not over-model this. The point is to reject bad next steps early.

## Selection Rules

- Pick one primary objective per iteration.
- Allow one small secondary cleanup only if it is directly adjacent to the primary objective.
- Prefer cross-layer bottlenecks over connector-local polish.
- Prefer fixing the core path over adding a new platform.
- Prefer reliability improvements over new surface area when the happy path is fragile.

## Execution Loop

### 1. Re-anchor

Restate the current phase goal and the highest-value bottleneck.

### 2. Choose

Pick the top candidate by value, not by personal curiosity.

### 3. Bound

Write explicit exit criteria before editing:

- what will be true after this iteration
- how it will be verified
- what is explicitly out of scope

### 4. Build

Implement the smallest coherent change set that moves the phase forward.

### 5. Verify

Use the fastest meaningful verification available:

- typecheck
- unit tests
- targeted integration path
- one real publish path when safe and credentials are ready

### 6. Review

After verification, ask:

- did this improve a real delivery path
- did it reduce drift between docs and implementation
- did it create new maintenance surface
- is the next best step still in the same phase

### 7. Decide

Choose one of:

- continue into the next high-value slice
- stop because the phase exit criteria are met
- stop because remaining work is blocked or low value
- stop and ask for product direction

## Hard Guardrails

- Do not spend an iteration on renames, directory moves, or abstraction cleanup unless they unblock the current phase.
- Do not keep polishing a connector once it is good enough for the current phase exit criteria.
- After two failed attempts on the same technical direction, stop and write down the blocker.
- If verification is impossible, say so clearly and avoid pretending the work is finished.
- If the next candidate mainly improves elegance rather than delivery, defer it.
- If the expected gain is local and the cost is systemic, skip it.

## Stop Conditions

Stop the loop when any of the following is true:

- the current phase exit criteria are satisfied
- the next candidate scores too low to justify another iteration
- further work requires credentials, accounts, or product decisions
- remaining work is mostly polish, not leverage
- the repo is stable enough that the next step should come from real usage feedback

## Iteration Output Contract

Every iteration should leave behind:

- code or docs that moved the current phase forward
- verification evidence
- a short note about what changed
- the next one to three candidate tasks
- a clear stop or continue decision

## Suggested Iteration Note Template

```md
# Iteration Note

## Phase

## Primary Objective

## Why This Now

## Exit Criteria

## Verification

## Result

## Next Candidates
```

## Script Guidance

If a script is added later, its job should be narrow:

- print the current loop checklist
- collect verification commands
- create an iteration note stub
- capture git status and changed files

It should not:

- autonomously choose the next task
- keep looping until no diffs remain
- treat low-level cleanup as mandatory progress

## Recommendation For This Repository

For `agent-social-publisher`, the best practice is:

1. keep the roadmap in `docs/delivery-plan.md`
2. keep the loop contract in this document
3. use `AGENTS.md` as the short entrypoint for future agent sessions
4. add a helper script only after the loop proves stable across several iterations
