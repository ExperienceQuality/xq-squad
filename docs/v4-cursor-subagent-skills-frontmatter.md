# Cursor subagent `skills:` frontmatter (v4 spike)

Issue #49 asked whether `.cursor/agents/*.md` supports native `skills:` frontmatter that auto-attaches skills.

## Finding (2026-12-27)

[Cursor subagent documentation](https://cursor.com/docs/subagents) lists these frontmatter fields:

| Field | Purpose |
|-------|---------|
| `name` | Identifier |
| `description` | Delegation hint for the parent agent |
| `model` | `inherit` or model id |
| `readonly` | Restrict writes |
| `is_background` | Non-blocking run |

There is **no** `skills:` (or `tools:`) field on subagent profiles. Skills are separate folders under `.cursor/skills/` with their own `SKILL.md` frontmatter (`name`, `description`, optional `paths`, etc.).

Subagents inherit parent tools including skill invocation; attaching playbooks is **reliable** when:

1. The Lead names a playbook in the task brief, and
2. Each subagent file keeps a **pointer index** (skill name + one-line when-to-use), not full playbook bodies.

Optional future: if Cursor adds `skills:` on agents, we can mirror `role_skills` from `squad.json` into frontmatter; until then the pointer index is the contract.

## Manual verification note

Live Cursor checks (dispatch `dev` with `dev-change`, `test` with `test-verify`) are documented in issue #49; run them in a consumer repo after install.