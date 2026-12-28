# XQ Squad

Install a versioned **Cursor-first** agent squad into a Git repository so the main
agent runs finalized specs through one repeatable **spec-to-closeout** flow.

Current release: **v4.1.0** — see [CHANGELOG.md](CHANGELOG.md),
[consumer rollout](docs/v4-rollout.md) (use **v4.1.0** or newer), and
[GitHub Releases](https://github.com/ExperienceQuality/xq-squad/releases).

## What it is

XQ Squad is an installable bundle: a portable Lead contract in `AGENTS.md`, a thin
always-on Cursor rule, on-demand skills (`xq-run`, `xq-review`, role playbooks),
two focused subagents (`dev`, `test`), and small Node helpers (`worktree.mjs`,
`cleanup.mjs`). There is no hosted service — only files in your repo plus GitHub
Release assets (`install.sh`, `update.sh`, `bootstrap-project.sh`, tarball, checksum).

**v4.1.0** is **Cursor-first**. Codex adapter parity is deferred to a follow-up
release (validator and Codex install tests stay in-repo behind `SQ_VALIDATE_CODEX=1`).
Cursor Projects Mode is opt-in: a Project coordinator dispatches workers with
`XQ_SQUAD_PROJECT_WORKER`. Standalone local sessions stay on Agent Lead + `xq-run`.
See [docs/cursor-projects.md](docs/cursor-projects.md).

## How it works

```mermaid
flowchart TD
  S[Finalized spec from Grok Bot] --> L[Agent Lead — main Cursor session]
  A[AGENTS.md + xq-squad.mdc] --> L
  L --> R[xq-run skill]
  R --> W1[Wave 1: dev + test subagents in isolated worktrees]
  W1 --> W2[Integrate worktrees + run verification commands]
  W2 --> W3[xq-review in a new Cursor chat — paste packet]
  W3 --> W4[Release after explicit approval]
  W4 --> V[Verify outcome]
  V --> C[cleanup.mjs --verified + MEMORY.md closeout]
  L --> M[(.squad/MEMORY.md — main agent only)]
```

Typical flow:

1. Paste or link a **finalized** spec (optional: `/caveman` for terse replies).
2. Main agent loads **`xq-run`**, reads `.squad/MEMORY.md` once, breaks work into tiny **`dev`** / **`test`** tasks.
3. Create isolated git worktrees (`node .squad/scripts/worktree.mjs create <task-id>`), run **dev** and **test** in parallel or test-first.
4. **Integrate** branches on the working branch (local merge commits are part of the run), run all verification commands from the spec.
5. Build the four-field **review packet**; user runs **`xq-review`** in a **fresh** Cursor chat and pastes the verdict back.
6. After **APPROVED**, ask before **each** commit (for packaging), push, PR, merge, or release.
7. After the outcome is verified, run **`cleanup.mjs`** with confirmation, close linked issues, update `MEMORY.md` only if something durable changed.

### Roles

| Role | Where | Responsibility |
| --- | --- | --- |
| **Agent Lead** | Main Cursor session | Owns `xq-run` from intake through closeout; never a subagent |
| **`dev`** | `.cursor/agents/dev.md` | One tiny implementation task in its worktree; no commit/push/PR; no `MEMORY.md` edits |
| **`test`** | `.cursor/agents/test.md` | Verification in its worktree; same guardrails as `dev` |

Playbooks: default `dev-change` and `test-verify` skills; add more `dev-*` / `test-*` or consumer `local-*` skills without bloating every run.

### Authority and guardrails

- **No Cursor hooks in v4** — approval before push, PR, merge, and release comes from these instructions plus your branch protection.
- **Local integration merges** (`worktree.mjs integrate`) on the integration branch are allowed without a separate approval step; **push**, **open/merge PR**, and **release** still need explicit user approval **per action**.
- Consumer-owned paths (`.squad/MEMORY.md`, `.squad/memory/`, `.squad/knowledge/`, `.agents/skills/`, `local-*` skills/rules/agents) are never deleted by upgrade retirement.

## Requirements

| Activity | Requirements |
| --- | --- |
| Install (`install.sh`) | POSIX `sh`, `git`, `curl`, `tar`, SHA-256 (`shasum`, `sha256sum`, or `openssl`). Target must be a Git repo without an existing `.squad/`. |
| Upgrade (`update.sh`) | Same as install, plus **Node.js 22+** (runs `upgrade-managed.mjs` from the new release). Target must have `.squad/install-state.json`. |
| **xq-run** worktrees | Node.js 22+, Git **2.36+** (`git worktree` porcelain), local filesystem. |

## Install

```bash
curl -LsSf https://github.com/ExperienceQuality/xq-squad/releases/download/v4.1.0/install.sh | sh -s -- --target . --version v4.1.0
```

Non-interactive (CI or piped) when squad-managed paths are dirty — add `--yes`:

```bash
curl -LsSf https://github.com/ExperienceQuality/xq-squad/releases/download/v4.1.0/install.sh | sh -s -- --target . --version v4.1.0 --yes
```

Local archive:

```bash
bash install.sh --target . --version v4.1.0 --archive squad-v4.1.0.tar.gz --checksum squad-v4.1.0.tar.gz.sha256
```

`install.sh` refuses to run over an existing `.squad/` — use `update.sh` to upgrade.

Project store bootstrap (run inside a Cursor Project):

```bash
curl -LsSf https://github.com/ExperienceQuality/xq-squad/releases/download/v4.1.0/bootstrap-project.sh | sh -s -- --scope user --version v4.1.0
```

### `install.sh` flags

| Flag | Meaning |
| --- | --- |
| `--target PATH` | Repository root (required). |
| `--version vX.Y.Z` | Release tag (required). |
| `--repo OWNER/REPO` | Default `ExperienceQuality/xq-squad`. |
| `--archive` / `--checksum` | Local tarball + checksum instead of download. |
| `--runtime cursor\|codex\|both` | Default `cursor`. Codex deferred for v4 consumers; flag kept for forward compatibility. |
| `--yes` | Proceed when uncommitted changes overlap squad-managed paths. |
| `--dry-run` | Preflight only. |

## Upgrade

```bash
curl -LsSf https://github.com/ExperienceQuality/xq-squad/releases/download/v4.1.0/update.sh | sh -s -- --target . --version v4.1.0 --remove-retired
```

Review updater output (hook stripping on older installs, retired files, protected memory paths) before you commit.

| Flag | Description |
| --- | --- |
| `--remove-retired` | Delete unmodified files the new release no longer ships (including stale v3 paths retired in `retired.json`). |
| `--keep-retired` | Keep unmodified retired files without prompting. |
| `--yes` | Same as installer for dirty paths; also removes unmodified retired files without prompting when neither `--remove-retired` nor `--keep-retired` is set. |

`update.sh` exits early when already at `--version` (v4+ releases without hooks do not try to reinstall hooks).

Ownership classes live in `.squad/squad.json` and hashes in `.squad/install-state.json`:

- **Managed** — `.cursor/agents/`, `.cursor/skills/`, `.cursor/rules/xq-squad*.mdc`, `.agents/skills/`, `.squad/schemas/`, `.squad/scripts/` (three-way merge rules in CONTRIBUTING).
- **Merge-managed** — `AGENTS.md` (marked section only), `.squad/squad.json`, `.squad/install-state.json`.
- **Consumer-owned** — `.squad/MEMORY.md`, `.squad/memory/`, `.squad/knowledge/`, `local-*` paths (never removed by `--remove-retired`).

### Upgrading from 1.x / 2.x / 3.x

Follow [docs/v4-rollout.md](docs/v4-rollout.md) using this release’s tarball. The updater retires Devin (1.x), legacy subagents, hooks, and v3 delivery files per `.squad/retired.json`. Use `--remove-retired` when you are ready to delete unmodified retired paths.

### Rollback

**Supported rollback:** `git revert` (or `git checkout`) of the **consumer upgrade commit** that applied the squad files.

`update.sh --allow-downgrade` is **not** a supported rollback path from v4 to older 2.x/3.x baselines (known failures on older updaters and conflict-prone downgrades). The flag may still exist for exceptional maintenance; do not use it for production rollback.

## Usage (Cursor)

Open the consumer repo in Cursor Agent chat. The managed `AGENTS.md` section and
`.cursor/rules/xq-squad.mdc` make the session the **Agent Lead**. For delivery,
invoke or follow **`xq-run`** with a finalized spec.

Example prompts:

```text
Run xq-run on this spec: [paste acceptance criteria and verification commands]
Add pagination to GET /orders with page size 50; verify with npm test.
```

**`xq-review`:** after integrate and checks, the Lead outputs a paste-ready prompt for a **new** chat (Cursor cannot open that chat for you — see spike #35 in repo docs).

### Optional: `caveman`

Terse session voice: `/caveman` or “caveman mode”. Code, paths, and persisted artifacts stay in normal prose.

## Skills and scripts (shipped)

| Skill | Purpose |
| --- | --- |
| `xq-run` | Spec-to-closeout playbook |
| `xq-review` | Unbiased review in a separate chat |
| `dev-change` | Default dev playbook |
| `test-verify` | Default test playbook |
| `caveman` | Optional terse replies |

| Script | Purpose |
| --- | --- |
| `worktree.mjs` | Create, list, integrate isolated task worktrees |
| `cleanup.mjs` | Post-verify cleanup (`--verified` gate) |
| `xq-review-packet.mjs` | Build/paste review packet helpers |
| `upgrade-managed.mjs`, `merge-agents.mjs`, … | Install/upgrade plumbing |

## What gets installed

```text
AGENTS.md                         # Managed Lead contract (appended to existing file)
.cursor/
  rules/xq-squad.mdc              # Always-on pointer to AGENTS.md + xq-run
  agents/dev.md, test.md          # v4 subagents only
  skills/xq-run, xq-review, dev-change, test-verify, caveman
.agents/skills/                   # Mirror of shared skills (Codex / dual-runtime layout)
.squad/
  squad.json, retired.json, install-state.json (generated)
  MEMORY.md                       # Consumer-owned starter template
  project-workflow.md             # Cursor Project coordinator workflow
  schemas/squad-config.schema.json
  scripts/                        # worktree, cleanup, upgrade helpers
```

Ephemeral (gitignored): `.squad/worktrees/`, `.squad/run/` when used.

## Repository layout (source)

```text
xq-squad/
├── distribution/          # Consumer tarball contents
├── install.sh, update.sh, bootstrap-project.sh
├── scripts/               # validate.sh, package-release.sh, validators
├── tests/
├── docs/                  # architecture, rollout, compatibility reports
└── README.md, CHANGELOG.md, CONTRIBUTING.md
```

## Development and testing

Requires **Node.js 22+** and Git **2.36+** for worktree tests.

```bash
bash scripts/validate.sh
node --test tests/*.test.mjs
for t in tests/*.test.sh; do bash "$t"; done
bash scripts/package-release.sh --version v4.1.0
```

## Releasing

CI runs `validate.sh` and the full test suite on every PR and push to `main`.
The Release workflow packages when `distribution/.squad/squad.json` `version` /
`release_tag` bump on `main`.

**Every version bump** must update `CHANGELOG.md`, `squad.json`, and every
`vX.Y.Z` pin in this README (enforced by `validate.sh`).

See [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/release-process.md](docs/release-process.md).

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) — source vs distribution, semver class, and checks.
[CHANGELOG.md](CHANGELOG.md) — release history.