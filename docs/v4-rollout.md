# xq-squad v4 — consumer rollout

Release owner: **XQ Squad — Release Manager**. Execute upgrades in consumer repos; do not batch-change repos from the xq-squad repo itself.

**Use [v4.0.1](https://github.com/ExperienceQuality/xq-squad/releases/tag/v4.0.1) or newer** — v4.0.0 shipped a stale `.squad/agents/lead.md`; hold rollout until v4.0.1 is published.

## Version pins

- Ship `distribution/.squad/squad.json` with `version` / `release_tag` matching the release (currently **`4.0.1`** / **`v4.0.1`**).
- Document the release in root **`CHANGELOG.md`** and root **`README.md`** (install/upgrade examples use the same `release_tag`).
- The release PR template no longer requires edits to `.squad/README.md` (retired in v4); pins live in **`squad.json`**, **`CHANGELOG.md`**, and **`README.md`** only.

## Readable consumers (14)

| Baseline | Repos |
| --- | --- |
| **v2.1.0 (10)** | `jvm-test-kit`, `xq-xcuitest-support`, `xq-svc-exercice`, `xq-platform`, `xq-svc-routine`, `xq-exercices-miniapp`, `xq-hub`, `xq-luthor` (`master`), `xq-financial-app`, `xq-db` |
| **v3.0.0 (1)** | `xq-infra` |
| **v3.1.0 cursor (3)** | `.github`, `xq-octopus`, `xq-test-mcp` |
| **Unverified** | `xq-jewy` — confirm install-state manually before upgrading |

## Rollback

Prefer **`git revert`** of the consumer upgrade commit. `update.sh --allow-downgrade` is **not** reliable for v4→v2.1.0 (known failures: unknown `--runtime=cursor` on older updaters; `.github` downgrade to v3.1.0 can exit 1 with conflicts).

## Phased order

1. **Canary:** clean `v2.1.0` **`xq-xcuitest-support`**; upgrade **`.github`** separately (untracked hook script cleanup; see P5 untracked-retired notices).
2. **Clean v2.1.0:** `jvm-test-kit`, `xq-hub`, `xq-svc-routine`, `xq-svc-exercice`.
3. **Consumer content:** `xq-luthor`, `xq-platform`, `xq-financial-app`, `xq-db`, `xq-infra`, `xq-octopus`, `xq-test-mcp`.
4. **Last:** `xq-exercices-miniapp` — add `.squad/` and `.cursor/` to **`.prettierignore`** before upgrade; mock run left 25 reformatted retired files and 4 kept-file conflicts without ignore.

## Upgrade commands (per repo)

```bash
# From repo root after downloading the v4.0.1 tarball + checksum from the GitHub release:
bash /path/to/xq-squad/update.sh \
  --target . \
  --version v4.0.1 \
  --archive squad-v4.0.1.tar.gz \
  --checksum squad-v4.0.1.tar.gz.sha256 \
  --remove-retired
```

Review updater output for hook stripping, protected `MEMORY.md` / `.squad/memory/` / `.agents/skills/`, and any **untracked-retired** paths before committing.

## Codex

v4.0.1 is **Cursor-first**. Codex adapters remain in the repository for a follow-up release; CI defers `validate-codex-adapter.mjs` and `install-runtime.test.sh` unless `SQ_VALIDATE_CODEX=1`.