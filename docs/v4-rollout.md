# xq-squad v4 — consumer rollout

Release owner: **XQ Squad — Release Manager**. Execute upgrades in consumer repos; do not batch-change repos from the xq-squad repo itself.

**Use [v4.1.0](https://github.com/ExperienceQuality/xq-squad/releases/tag/v4.1.0) or newer.** Consumers jump from v2.1.0, v3.0.0, v3.1.0, or v4.0.1 straight to v4.1.0. Do not stop on v4.0.1.

## Version pins

- Ship `distribution/.squad/squad.json` with `version` / `release_tag` matching the release (currently **`4.1.0`** / **`v4.1.0`**).
- Document the release in root **`CHANGELOG.md`** and root **`README.md`** (install/upgrade examples use the same `release_tag`).
- The release PR template no longer requires edits to `.squad/README.md` (retired in v4); pins live in **`squad.json`**, **`CHANGELOG.md`**, and **`README.md`** only.

## Readable consumers (14)

| Baseline | Repos |
| --- | --- |
| **v2.1.0 (10)** | `jvm-test-kit`, `xq-xcuitest-support`, `xq-svc-exercice`, `xq-platform`, `xq-svc-routine`, `xq-exercices-miniapp`, `xq-hub`, `xq-luthor` (`master`), `xq-financial-app`, `xq-db` |
| **v3.0.0 (1)** | `xq-infra` |
| **v3.1.0 cursor (3)** | `.github`, `xq-octopus`, `xq-test-mcp` |
| **v4.0.1** | any repo already on the v4.0.1 canary |
| **Unverified** | `xq-jewy` — confirm install-state manually before upgrading |

## Rollback

Prefer **`git revert`** of the consumer upgrade commit. `update.sh --allow-downgrade` is **not** reliable for v4→v2.1.0 (known failures: unknown `--runtime=cursor` on older updaters; `.github` downgrade to v3.1.0 can exit 1 with conflicts). Project store files from `bootstrap-project.sh` are **not** reverted by `git revert`; see [`docs/cursor-projects.md`](cursor-projects.md).

## Phased order

1. **Canary:** clean `v2.1.0` **`xq-xcuitest-support`**; upgrade **`.github`** separately (untracked hook script cleanup; watch `MEMORY.md` preservation).
2. **Clean v2.1.0:** `jvm-test-kit`, `xq-hub`, `xq-svc-routine`, `xq-svc-exercice`.
3. **Consumer content:** `xq-luthor`, `xq-platform`, `xq-financial-app`, `xq-db`, `xq-infra`, `xq-octopus`, `xq-test-mcp`.
4. **Last:** `xq-exercices-miniapp` — add `.squad/` and `.cursor/` to **`.prettierignore`** before upgrade; mock run left 25 reformatted retired files and 4 kept-file conflicts without ignore.

## Upgrade commands (per repo)

```bash
# From repo root after downloading the v4.1.0 tarball + checksum from the GitHub release:
bash /path/to/xq-squad/update.sh \
  --target . \
  --version v4.1.0 \
  --archive squad-v4.1.0.tar.gz \
  --checksum squad-v4.1.0.tar.gz.sha256 \
  --remove-retired
```

Review updater output for hook stripping, protected `MEMORY.md` / `.squad/memory/` / `.agents/skills/`, and any **untracked-retired** paths before committing. v4.1.0 keeps a custom `MEMORY.md` without writing `MEMORY.md.squad-upstream`, including repos whose v4.0.1 `install-state.json` no longer lists `MEMORY.md` as managed.

Cursor Project coordinators then run `bootstrap-project.sh` inside the Project. Mixed repos still below 4.1.0 use the coordinator fallback brief.

## Codex

v4.1.0 is **Cursor-first**. Codex adapters remain in the repository for a follow-up release; CI defers `validate-codex-adapter.mjs` and `install-runtime.test.sh` unless `SQ_VALIDATE_CODEX=1`.
