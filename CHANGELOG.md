# Changelog

## [4.1.0] - 2026-12-28

### Added

- Cursor Projects Mode: dual-mode entry contract, `XQ_SQUAD_PROJECT_WORKER` trigger, Project Worker Mode in `dev-change` / `test-verify` / `xq-review`, multi-repo coordinator workflow `.squad/project-workflow.md`, and release asset `bootstrap-project.sh`.
- Opt-in Project Worker `dev-change` and `test-verify` workers may commit, push to the assigned feature branch, and open or update a **Draft PR** without separate per-action approval. Ready-for-review, merge, and release still need explicit human approval. Reviewers stay read-only.

### Changed

- **Minor.** Standalone Local Mode remains the default when the worker marker is absent. Consumer-owned paths are unchanged. Consumers jump from v2.1.0 / v3.x / v4.0.1 to **v4.1.0**; use `update.sh --version v4.1.0 --remove-retired`.
- Upgrade no longer treats consumer-owned **`.squad/MEMORY.md`** as a managed conflict, including the untracked case after a v4.0.1 upgrade.

### Upgrade

- See `docs/v4-rollout.md` and `docs/cursor-projects.md`. Git gates are instruction-enforced unless a consumer enables branch protection (`docs/protect-main.md`). `main` protection is optional and currently off on xq-squad.

## [4.0.1] - 2026-12-27

### Fixed

- Removed stale v3 **`distribution/.squad/agents/lead.md`** from the tarball; the Lead contract is only **`AGENTS.md`** + **`xq-run`**. Retire consumer copies with `update.sh --version v4.0.1 --remove-retired`.
- **`xq-squad.mdc`** no longer points at `lead.md`.
- **`README.md`** rewritten for the v4 Cursor-first workflow; **Rollback** documents **`git revert`** only (not `update.sh --allow-downgrade` from v4).
- Starter **`MEMORY.md`** template wording; **`AGENTS.md`** / **`xq-run`** clarify that local **integration merges** are allowed while push/PR/release still need explicit approval.

## [4.0.0] - 2026-12-27

### Added

- **`xq-run`** spec-to-closeout playbook, **`dev`** / **`test`** subagents, **`worktree.mjs`** / **`cleanup.mjs`**, and **`xq-review`** fresh-chat review.
- `memory_schema_version` **2.0.0** in `squad.json` / `install-state.json`.

### Changed

- **Major:** Cursor-first lean distribution — no Cursor hooks, no `squad-delivery` / concurrent-delivery / goldfish skills in the default adapter set.
- Upgrade strips squad hook entries when the release ships no `hooks.json`; retirement protects consumer `MEMORY.md`, `.squad/memory/`, `.squad/knowledge/`, and `.agents/skills/`.

### Removed

- Cursor hooks, legacy Cursor subagents (`analyst`, `implementer`, `tester`, `memory-maintainer`), v3 workflows/schemas/delivery scripts from the shipped tarball (see `distribution/.squad/retired.json`).

### Upgrade

- See `docs/v4-rollout.md`. Use `update.sh --version v4.0.0 --remove-retired` per repo; rollback via **`git revert`** of the upgrade commit.

## [3.1.0] - 2026-12-13

### Added

- Codex runtime adapter (CLI, desktop app, IDE extension) alongside Cursor
  ([#45](https://github.com/ExperienceQuality/xq-squad/issues/45)):
  `.codex/agents/*.toml`, `.codex/rules/git-guard.rules`, `.codex/hooks.json`,
  shared skills under `.agents/skills/`.
- `install.sh` / `update.sh` `--runtime cursor|codex|both` (default `cursor`);
  choice recorded in `.squad/install-state.json` and preserved on upgrade.
- Automated Goldfish Review on Codex via
  `node .squad/scripts/goldfish-review-codex.mjs`
  (`codex exec --sandbox read-only --ephemeral`). Cursor keeps the v3.0.0
  manual new-chat paste flow.
- `docs/codex-compatibility-report.md` and `scripts/validate-codex-adapter.mjs`.

### Changed

- Concurrent-delivery claims moved to `<main-checkout>/.squad/run/` (outside
  `.git`, Codex `workspace-write` friendly). Legacy
  `<git-common-dir>/squad/run/` migrates once when present.
- Portable `AGENTS.md` Lead contract for Cursor + Codex; `.squad/` docs no
  longer Cursor-only.
- Ownership globs expanded for `.agents/skills/**`, `.codex/**` (additive).

### Upgrade

- Existing Cursor consumers: `update.sh --version v3.1.0` (default runtime
  stays `cursor`).
- Adopt Codex: `update.sh --version v3.1.0 --runtime codex` or `--runtime both`.
- Codex hooks need project trust + per-hook hash review before they fire.
- Git worktree/commit under Codex may need a writable `.git` (see README Codex
  sandbox notes).

## [3.0.0] - 2026-11-26

### Removed

- Cursor Task subagent `.cursor/agents/reviewer.md` (decision G1, #36). Review no
  longer runs as a Lead subagent or same-session "embody the reviewer" fallback.

### Added

- Goldfish review workflow (`.squad/workflows/goldfish-review.md`) and
  `goldfish-review` skill: the Lead stops at REVIEW with a four-field paste packet;
  the user opens a **new visible chat** and pastes it; the Lead includes the
  verdict verbatim in Delivery.
- REVIEW stage in the delivery workflow (between Integration and Verification).

### Changed

- `.squad/agents/lead.md`, `squad-delivery`, `xq-squad.mdc`, and `AGENTS.md`:
  delegate subagents for analyst/implementer/tester/memory-maintainer only;
  review is BLOCKED until goldfish review returns; side chats forbidden for review.
- `.squad/agents/reviewer.md`: goldfish-only role contract and packet rules.
- Major version bump: required behavior change (human review step, no subagent
  review). Upgrade notes: run `update.sh --version v3.0.0`; remove retired
  `.cursor/agents/reviewer.md` with `--remove-retired` when ready.

## [2.1.0] - 2026-11-15

### Added

- New managed skill `caveman` (`.cursor/skills/caveman/SKILL.md`): terse
  session voice that drops fluff while keeping technical facts verbatim.
  Trigger with `/caveman`, "caveman mode", "talk like caveman", "be brief",
  or "less tokens"; stop with "stop caveman" or "normal mode". Levels:
  `lite`, `full` (default), `ultra`, plus `/caveman status`. Adapted from
  [JuliusBrussee/caveman](https://github.com/JuliusBrussee/caveman)
  (Apache-2.0). Registered in `squad.json` under `components.skills`.

## [2.0.0] - 2026-11-02

### Removed

- The Devin adapter (decision D1: xq-squad supports Cursor only).
  `distribution/.devin/` is no longer shipped, `squad.json` has no `devin`
  runtime or `devin_profile`, and skill paths point to `.cursor/skills/`.
  The Devin compatibility report is archived at
  [`docs/archive/devin-compatibility-report.md`](docs/archive/devin-compatibility-report.md).

### Changed

- Retired-file handling: `.squad/retired.json` lists files a release no
  longer ships. `upgrade-managed.mjs` never reports them as conflicts and
  drops them from `managed_files`; unmodified ones are deleted only with
  consent, files you changed are kept and reported, and `local-*` files are
  never touched. A deprecation notice lists each file.
- `update.sh` flags: `--remove-retired` (also a cleanup-only pass at the
  installed version), `--keep-retired`, and `--allow-downgrade`. `--yes` also
  deletes unmodified retired files; otherwise `update.sh` asks on the terminal
  and keeps them when there is none.
- `install-state.json`: `ownership` is refreshed from the new `squad.json` on
  every upgrade, and kept retired files are recorded under `retired_files`.
- `squad.json` is Cursor-only and gains `components.manifests.retired`.
- Node.js 22 or newer: `update.sh` refuses an older Node or none before
  changing anything; `install.sh` installs without Node 22 but does not write
  or merge `.cursor/hooks.json` and warns that the guardrails are unenforced.
  CI runs on Node 22.
- `update.sh` refuses a downgrade without `--allow-downgrade`.
- `scripts/validate.sh` fails if `distribution/.devin` exists, validates
  `retired.json`, and checks relative links in the repository docs.

### Fixed

- AF-01: the three v1.4.0 Cursor hooks (`xq-squad-git-guard`,
  `xq-squad-scope-guard`, `xq-squad-verify-reminder`) printed nothing when
  the repository path had spaces, non-ASCII characters, or a symlinked
  parent, because the entry-point check compared `import.meta.url` with a raw
  `file://` path. They now compare against the resolved file URL.

### Migration

- See "Upgrading from 1.x" in the README. Teams using Devin stay on 1.x.
- History docs under `docs/ideas/` and `tasks/` still mention Devin.

## [1.4.0] - 2026-11-01

### Added

- Cursor runtime adapter, installed alongside the Devin adapter:
  `.cursor/rules/xq-squad.mdc` (always-on Lead rule), `.cursor/agents/`
  (analyst, implementer, tester, reviewer, memory-maintainer subagents that
  reference `.squad/agents/<role>.md`), `.cursor/skills/` (same skills as
  `.devin/skills/`), and `.cursor/hooks.json` with three hooks:
  `xq-squad-git-guard` (asks before commit/push/PR/release),
  `xq-squad-scope-guard` (denies writes outside a concurrent delivery's
  claimed scope; fails closed inside a delivery worktree), and
  `xq-squad-verify-reminder` (one verification follow-up on stop).
- `squad.json` `runtimes` catalog plus `cursor_profile`/`cursor_path`,
  `rules`, and `hooks` components; Cursor ownership patterns.
- `.squad/scripts/merge-cursor-hooks.mjs`: merge-managed `.cursor/hooks.json`.
- `scripts/validate-cursor-adapter.mjs` (run by `validate.sh`), and tests
  `tests/cursor-adapter.test.mjs` and `tests/install-cursor.test.sh`.
- Docs: `docs/architecture.md`, `docs/cursor-integration.md`,
  `docs/cursor-compatibility-report.md`.

### Changed

- Canonical `.squad/` contracts are runtime-neutral ("agent session" instead
  of "Devin session"); behavior is unchanged.
- `install.sh` copies adapter directories file by file. A differing existing
  consumer file is kept, the release copy written to `<file>.squad-upstream`,
  and the file stays consumer-owned.
- Release archives are byte-for-byte reproducible (fixed mtimes/ownership).

### Fixed

- `update.sh` no longer overwrites consumer edits when upstream also changed
  a managed file. The old merge used the consumer file as its base, so
  upstream silently won. Now the consumer file is kept, upstream is written
  to `<file>.squad-upstream`, the conflict is reported, and the recorded
  baseline is not advanced, so the edit stays detected on later updates.

## [1.3.0] - 2026-10-31

### Added

- New managed helper `.squad/scripts/fetch-openapi-spec.mjs`: downloads the
  latest `openapi/<service>/openapi.yaml` contract from the centralized
  `xq-luthor` repository into the consumer repo root `openapi/` directory.
  Supports `--all`, `--list`, `--out`, `--ref`, and `--repo`; authenticates via
  the `gh` CLI, `GH_TOKEN`/`GITHUB_TOKEN`, or unauthenticated access for
  public repos; output is anchored to the git repo root regardless of the
  caller's working directory.
- New managed skill `fetch-openapi-spec`
  (`.devin/skills/fetch-openapi-spec/SKILL.md`): lets the consumer's agent
  sync API contracts on request, reporting the resolved source sha and
  surfacing the contract diff before any client regeneration. Registered in
  `squad.json` under `components.skills`.

## [1.2.1] - 2026-10-30

### Fixed

- `update.sh` now installs managed files first shipped by a release. The
  upgrader previously only iterated the consumer's recorded `managed_files`,
  so files new to a release — such as `train-me` in v1.2.0 — were never
  copied or registered. Consumers on v1.2.0 receive `train-me` automatically
  with this update; a differing consumer file at a new managed path is
  preserved and reported as a conflict.

## [1.2.0] - 2026-10-30

### Added

- New managed skill `train-me` (`.devin/skills/train-me/SKILL.md`): a patient
  tutor that helps the user learn any technical topic through simple
  explanations, analogies, and guided questions. Registered in `squad.json`
  under `components.skills`.

### Fixed

- Concurrent `acquire` no longer fails permanently on transient registry
  mutex contention during activation. Mutex-busy results are flagged
  (`contended: true`) and the activation lock retries briefly before
  reporting retained-claim recovery.

## [1.1.0] - 2026-10-25

### Added

- Opt-in concurrent delivery protocol for separate Devin sessions in the same
  consumer repository: approved per-delivery worktree isolation
  (`.squad/worktrees/<id>` on `squad/<id>`), hard-blocking scope claims in a
  shared common-dir registry, explicit stopped-confirmation resume/release
  that preserves work, delivery-write verification, and delivery-local memory
  sources (`memory-search.mjs --source`). Requires Node.js ≥ 20 in the
  consumer and a base commit containing compatible installed `.squad` helpers.
  Validated end-to-end with two real Devin CLI sessions; see
  `docs/archive/devin-compatibility-report.md` and
  `distribution/.squad/workflows/concurrent-delivery.md`.

### Fixed

- The Lead contract is now inside the managed `AGENTS.md` section, so it is installed into repositories that already have an `AGENTS.md`. Upgrading repairs v1.0.0–v1.0.4 installs and removes the legacy duplicated block; release packaging stamps the managed marker with the package version.

## [1.0.4]

### Added

- Mermaid anatomy and delivery-lifecycle diagrams in the repo and distribution READMEs.
- `docs/ideas/concurrent-delivery.md` — design note for parallel squad deliveries via worktree isolation.
- Rebase-onto-remote-target requirement before any authorized push or PR (`workflows/delivery.md`, `agents/lead.md`).

## [1.0.3]

### Added

- Consumer usage documentation: "Using the squad" and "Updating" sections in README covering Devin chat usage, delegation fallback, memory, and authority boundaries; expanded "How to use" in `.squad/README.md` shipped to consumers.

### Changed

- `update.sh` is now published as a release asset, so upgrades can be piped via `curl | sh` like installs.

## [1.0.2]

### Fixed

- Install/update no longer require confirmation or `--yes` for uncommitted changes that don't overlap squad-managed paths (`AGENTS.md`, `.devin/`, `.squad/`). Only overlapping dirty files prompt or fail non-interactively.

## [1.0.1]

### Fixed

- Installer no longer requires Node.js or shasum (POSIX fallbacks for AGENTS.md merge and install-state; sha256sum/openssl supported).

## [1.0.0] - 2026-10-17

### Added

- Initial XQ Squad release.
- Agent Lead contract and delivery workflow.
- Specialist subagent profiles: analyst, implementer, tester, reviewer, memory-maintainer.
- `.devin/skills/squad-delivery` on-demand skill.
- Shared memory schema, NDJSON update and search scripts.
- Versioned release packaging with deterministic archive and SHA-256 checksum.
- Safe installer with managed `AGENTS.md` section, idempotency, and preflight checks.
- Safe updater with ownership classes and consumer-edit preservation.
- Validation, install, upgrade, and end-to-end tests.
