# Dry-run: `xq-run` on a sample finalized spec

Walkthrough for epic #54 / issue #48 verification. No code changes; exercises the playbook gates.

## Sample spec (as from Grok Bot)

```markdown
## Goal
Add `GET /health` returning `{ "ok": true }`.

## Acceptance criteria
- Route responds 200 with JSON body `{"ok":true}`.
- Unit test covers the handler.

## Non-goals
- Auth, metrics, database.

## Verification
- `npm test`
- `curl -s localhost:3000/health` (after manual smoke, optional)

## Hints
- `src/server.ts`, `src/routes/`
```

## Wave 0 — Intake

- All required fields present → no blocking question.
- Main agent reads `.squad/MEMORY.md` once; notes testing commands if listed.

## Tasks

| id | kind | summary |
|----|------|---------|
| test-health | test | Add failing test for GET /health |
| dev-health | dev | Implement route until test passes |
| review-packet | review | (implicit) build 4-field packet after integrate |
| release-pr | release | Commit/push/PR after approvals |

Wave 1 mode: **parallel** `test-health` + `dev-health` in separate worktrees (or test-first if user prefers).

## Wave 2 — Integrate

- Merge worktrees; run `npm test`; record observed result in review packet.

## Wave 3 — Review

- User opens new chat with `xq-review` + packet; pastes `APPROVED` back.

## Wave 4 — Release

- Main agent asks explicitly to commit → push → open PR; user says yes per step.

## Wave 5 — Verify then closeout

- Wait for CI green / merge / user confirmation.
- **Then** cleanup worktrees, close linked issue if authorized.
- Update `MEMORY.md` only if e.g. health-check pattern is a new repo convention; else `UNCHANGED`.
- Short final report.

## MEMORY.md flow check

- Subagent briefs include at most 3 memory lines.
- Subagents never write memory.
- Closeout edit only after verified outcome.