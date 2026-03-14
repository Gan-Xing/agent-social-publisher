# Autonomy State

This folder stores the repository-side state for autonomous delivery work.

## Files

- `backlog.md`: active and upcoming candidate tasks
- `blockers.md`: things the agent should not keep retrying without new input
- `checkpoints/`: timestamped notes created after autonomous work batches

## Rules

- Keep entries short and decision-oriented.
- Prefer phase and delivery impact over implementation detail.
- When blocked, update `blockers.md` instead of repeatedly probing the same dead end.
- After each meaningful autonomous batch, create a checkpoint note.
- Do not treat these files as a product roadmap replacement; the roadmap lives in `docs/`.
