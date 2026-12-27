# Cursor Projects Mode (coordinator as Lead)

xq-squad v4.1.0 adds opt-in **Project Worker Mode** so a Cursor Project coordinator can dispatch scoped Cloud Agent workers across repos. Standalone local sessions stay on Agent Lead + `xq-run` when the worker marker is absent.

Consumer rollout jumps to **v4.1.0**. Mixed repos still on older installs use the coordinator fallback brief.

## Install the coordinator workflow

Run inside a Cursor Project (the store mounts must already exist):

```bash
curl -LsSf https://github.com/ExperienceQuality/xq-squad/releases/download/v4.1.0/bootstrap-project.sh | sh -s -- --scope user --version v4.1.0
curl -LsSf https://github.com/ExperienceQuality/xq-squad/releases/download/v4.1.0/bootstrap-project.sh | sh -s -- --scope project --version v4.1.0
```

| Flag | Store | Audience |
| --- | --- | --- |
| `--scope user` | `/cursor/stores/user` | Follows you across Projects |
| `--scope project` | `/cursor/stores/self` | Shared with teammates in a multiplayer Project |
| `--version vX.Y.Z` | required | Release to install |
| `--dry-run` | | Show planned writes; write nothing |
| `--store-dir PATH` | | Test override for the store directory |
| `--archive` / `--checksum` | | Local tarball install, same as `install.sh` |

Environment override for tests: `XQ_SQUAD_STORE_DIR`. `--store-dir` wins when both are set.

The script refuses to create a missing store mount. Run it inside a Cursor Project.

## Store files

Confirmed preferences filename: **`preferences.md`** in both `/cursor/stores/user` and `/cursor/stores/self` ([Grok Help: Projects](https://grok.com/help/ai-features/projects)). A local editor session may not mount `/cursor/stores`; bootstrap then exits non-zero.

Bootstrap writes:

- `workflows/xq-squad.md` — copy of the release `project-workflow.md`
- `workflows/.xq-squad-bootstrap` — installed version and content hash
- a managed block in `preferences.md` between `<!-- XQ_SQUAD_MANAGED_START version:... -->` and `<!-- XQ_SQUAD_MANAGED_END -->`

User content outside that block is preserved. Malformed managed markers stop the script without overwriting the file.

If `workflows/xq-squad.md` was edited locally, bootstrap keeps your file, writes the new version to `workflows/xq-squad.md.squad-upstream`, and exits non-zero.

## Scope winner

If both scopes are installed, **project scope wins** inside that Project. User scope is the default across Projects when project scope is absent.

## Coordinator rules

Follow `.squad/project-workflow.md` after a consumer upgrade, or `workflows/xq-squad.md` in the Project store:

1. Coordinator is Lead. Dispatch workers with `<!-- XQ_SQUAD_PROJECT_WORKER skill:<name> branch:<name> -->`.
2. Project Context owns cross-repo orchestration. Repo `.squad/MEMORY.md` stays local. Brief workers with 1–3 memory lines.
3. Native Project Worker Mode only when the repo install is **>= 4.1.0**. Otherwise put scoped-worker, Git, and read-only review rules in the brief.
4. Parallel across repos. Sequential dev then test (or the reverse) on one feature branch and one Draft PR per repo.
5. Fresh `xq-review` worker per repo Draft PR and per re-review.
6. One combined human approval summary before ready-for-review, merge, or release.

Draft PRs stay draft until that approval. Cursor Project seed preferences that prefer ready PRs do not override this gate.

## Rollback

`git revert` of a consumer upgrade commit does **not** revert Project store files.

To roll back a store:

1. Delete or restore `workflows/xq-squad.md` (and `workflows/xq-squad.md.squad-upstream` if present).
2. Remove the managed block from `preferences.md`, or restore a previous copy of that file.
3. Delete `workflows/.xq-squad-bootstrap`.

Re-run `bootstrap-project.sh` with the desired `--version` after rollback if you want a known install.
