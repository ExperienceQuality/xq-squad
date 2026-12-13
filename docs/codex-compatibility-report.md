# Codex Compatibility Report

Companion to [`cursor-compatibility-report.md`](cursor-compatibility-report.md).
Covers Codex CLI, Codex desktop app, Codex IDE extension, and `--runtime both`
with Cursor. Epic: [#45](https://github.com/ExperienceQuality/xq-squad/issues/45).

## Verified (automated, this repository)

- Codex role adapters (`.codex/agents/*.toml`) require `name`, `description`,
  `developer_instructions` and point at `.squad/agents/*.md`
  (`scripts/validate-codex-adapter.mjs`, `scripts/validate-cursor-adapter.mjs`).
- Shared skills under `.agents/skills/` ship with valid frontmatter; no
  hardcoded `.cursor/skills/` dead paths.
- Codex `git-guard.rules` uses `prefix_rule(..., decision="prompt")` for
  `git commit`, `git push`, `gh pr create`, `gh release create`.
- Codex hooks (`.codex/hooks.json`): PreToolUse scope guard parses
  `apply_patch` targets; Stop verify-reminder uses `decision: "block"` and
  `stop_hook_active` as the loop guard (`tests/cursor-adapter.test.mjs`).
- Goldfish on Codex: `goldfish-review-codex.mjs` builds a Lead-suppressing
  prompt and invokes `codex exec --sandbox read-only --ephemeral`; invalid
  verdict / missing binary fail closed (`tests/goldfish-review.test.mjs`).
- Concurrent delivery claims live under `<main>/.squad/run/` (outside `.git`)
  with legacy `<git-common-dir>/squad/run/` migration
  (`tests/delivery-registry.test.mjs`, `tests/delivery-session.test.mjs`).
- Installer/updater `--runtime cursor|codex|both` (default `cursor`) records
  `runtime` in `.squad/install-state.json` and merges `.codex/hooks.json`
  non-destructively (`tests/install-runtime.test.sh`).

## Not verified (manual / live Codex)

- Real Codex CLI, desktop app, and IDE extension sessions: AGENTS.md load,
  custom agent spawn, skill discovery from `.agents/skills/`, project-trust +
  hook-hash review UX.
- Dual-runtime repo in Cursor: whether `.agents/skills/` and `.cursor/skills/`
  both appear or one shadows the other (AC for #40).
- Live `codex exec` goldfish run against a planted defect (automation unit
  tests mock `spawn`).
- Writable-`.git` escalation via `sandbox_workspace_write.writable_roots` on
  current Codex releases (documented contract; behavior is undocumented
  upstream).

## Recommended manual gate

1. `install.sh --runtime codex` (and separately `--runtime both`) into a sample
   repo; open it in Codex CLI, desktop, and IDE extension.
2. Trust the project; review and trust each hook hash.
3. Confirm Lead identity from `AGENTS.md`; spawn `analyst` /
   `implementer` / `tester` / `memory-maintainer`.
4. List skills from `.agents/skills/`; run a small delivery including goldfish
   via `goldfish-review-codex.mjs`.
5. Attempt `git push` (prompt), out-of-scope `apply_patch` (deny), stop with
   dirty delivery worktree (one verify reminder).
6. In `--runtime both`, open the same repo in Cursor and confirm Cursor adapter
   still works with no regression.

## Parity notes vs Cursor

| Concern | Cursor | Codex |
| --- | --- | --- |
| Lead always-on | `AGENTS.md` + `.cursor/rules/xq-squad.mdc` | `AGENTS.md` |
| Specialists | `.cursor/agents/*.md` (`readonly` fence) | `.codex/agents/*.toml` (instruction-level read-only for analyst) |
| Skills | `.cursor/skills/` | `.agents/skills/` |
| Git guard | `beforeShellExecution` ask | `.codex/rules` `prefix_rule` prompt (exact argv prefix) |
| Scope guard | `preToolUse` Write\|Delete + `file_path` | `PreToolUse` apply_patch/Edit/Write + patch parse |
| Verify reminder | `stop` + `loop_limit: 1` | `Stop` + `stop_hook_active` |
| Goldfish | Manual new chat paste | `codex exec --sandbox read-only --ephemeral` |
| Hooks load | Project hooks when configured | Project trusted **and** each hook hash reviewed |
| Claims | `.squad/run/` (main checkout) | Same; `.git` still RO unless writable_roots/escalation |
