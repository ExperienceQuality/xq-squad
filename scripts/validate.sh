#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST_DIR="${REPO_ROOT}/distribution"

errors=0

error() {
  echo "Error: $1" >&2
  errors=$((errors + 1))
}

[[ -d "$DIST_DIR" ]] || error "distribution directory missing"
[[ -f "$DIST_DIR/AGENTS.md" ]] || error "AGENTS.md missing"
[[ -f "$DIST_DIR/.squad/squad.json" ]] || error ".squad/squad.json missing"
[[ -f "$DIST_DIR/.squad/schemas/squad-config.schema.json" ]] || error "config schema missing"
for m in worktree cleanup xq-review-packet delivery-worktree upgrade-managed merge-agents write-install-state runtime-select merge-cursor-hooks merge-codex-hooks; do
  [[ -f "$DIST_DIR/.squad/scripts/$m.mjs" ]] || error "v4 script missing: .squad/scripts/$m.mjs"
done
for s in xq-run xq-review dev-change test-verify caveman; do
  [[ -f "$DIST_DIR/.cursor/skills/$s/SKILL.md" ]] || error "v4 skill missing: .cursor/skills/$s/SKILL.md"
  [[ -f "$DIST_DIR/.agents/skills/$s/SKILL.md" ]] || error "v4 skill missing: .agents/skills/$s/SKILL.md"
done
[[ ! -f "$DIST_DIR/.cursor/hooks.json" ]] || error "v4 must not ship .cursor/hooks.json"
[[ -e "$DIST_DIR/.devin" ]] && error "distribution/.devin must not exist: the Devin adapter was retired (D1)"
[[ -f "$DIST_DIR/.squad/retired.json" ]] || error ".squad/retired.json missing"
[[ -f "$DIST_DIR/.squad/project-workflow.md" ]] || error ".squad/project-workflow.md missing"
[[ -f "$REPO_ROOT/bootstrap-project.sh" ]] || error "bootstrap-project.sh missing"
if [[ -f "$REPO_ROOT/bootstrap-project.sh" ]]; then
  sh -n "$REPO_ROOT/bootstrap-project.sh" || error "bootstrap-project.sh failed sh -n"
  if command -v dash >/dev/null 2>&1; then
    dash -n "$REPO_ROOT/bootstrap-project.sh" || error "bootstrap-project.sh failed dash -n"
  fi
  grep -q -- '--version' "$REPO_ROOT/bootstrap-project.sh" || error "bootstrap-project.sh must require --version"
  grep -q 'checksum mismatch' "$REPO_ROOT/bootstrap-project.sh" || error "bootstrap-project.sh must verify SHA-256"
fi
if [[ -f "$DIST_DIR/AGENTS.md" ]] && ! grep -q 'XQ_SQUAD_PROJECT_WORKER' "$DIST_DIR/AGENTS.md"; then
  error "AGENTS.md missing XQ_SQUAD_PROJECT_WORKER contract"
fi
if [[ -f "$DIST_DIR/.cursor/rules/xq-squad.mdc" ]] && ! grep -q 'XQ_SQUAD_PROJECT_WORKER' "$DIST_DIR/.cursor/rules/xq-squad.mdc"; then
  error "xq-squad.mdc missing XQ_SQUAD_PROJECT_WORKER contract"
fi
for s in dev-change test-verify xq-review; do
  for root in .cursor/skills .agents/skills; do
    f="$DIST_DIR/$root/$s/SKILL.md"
    if [[ -f "$f" ]] && ! grep -q 'XQ_SQUAD_PROJECT_WORKER' "$f"; then
      error "$root/$s/SKILL.md missing XQ_SQUAD_PROJECT_WORKER contract"
    fi
  done
done
if [[ -f "$DIST_DIR/.squad/squad.json" ]]; then
  node -e '
    const s = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
    if (s.components?.workflows?.["project-workflow"]?.path !== "project-workflow.md") process.exit(1);
    if (!(s.ownership?.upstream_managed || []).includes(".squad/project-workflow.md")) process.exit(2);
  ' "$DIST_DIR/.squad/squad.json" || error "squad.json missing project-workflow registration"
fi
[[ -f "$DIST_DIR/.squad/agents/lead.md" ]] && error "distribution must not ship .squad/agents/lead.md (retired in v4.0.1; use AGENTS.md)"
while IFS= read -r -d '' f; do
  case "$f" in
    */merge-agents.mjs|*/retired.json) continue ;;
    *)
      if grep -qF '.squad/agents/lead.md' "$f" 2>/dev/null; then
        error "shipped file references .squad/agents/lead.md: ${f#"$DIST_DIR"/}"
      fi
      ;;
  esac
done < <(find "$DIST_DIR" -type f \( -name '*.md' -o -name '*.mdc' -o -name '*.json' -o -name '*.mjs' \) -print0)

# Runtime adapters against documented formats and canonical contracts
node "${REPO_ROOT}/scripts/validate-cursor-adapter.mjs" "$DIST_DIR" || error "Cursor adapter validation failed"
if [[ "${SQ_VALIDATE_CODEX:-}" == "1" ]]; then
  node "${REPO_ROOT}/scripts/validate-codex-adapter.mjs" "$DIST_DIR" || error "Codex adapter validation failed"
else
  echo "Codex adapter validation deferred (set SQ_VALIDATE_CODEX=1 to enable)"
fi

# AGENTS.md size check (16 KiB budget for always-loaded agent instructions)
if [[ -f "$DIST_DIR/AGENTS.md" ]]; then
  size=$(wc -c < "$DIST_DIR/AGENTS.md")
  if [[ "$size" -gt 16384 ]]; then
    error "AGENTS.md exceeds 16 KiB: $size bytes"
  fi

  if ! awk '
    /<!-- XQ_SQUAD_MANAGED_START/ {
      if (inside || starts++) invalid = 1
      inside = 1
      next
    }
    /<!-- XQ_SQUAD_MANAGED_END -->/ {
      if (!inside || ends++) invalid = 1
      inside = 0
      next
    }
    !inside && /[^[:space:]]/ { invalid = 1 }
    END {
      if (inside || starts != 1 || ends != 1 || invalid) exit 1
    }
  ' "$DIST_DIR/AGENTS.md"; then
    error "AGENTS.md has content outside its managed section or invalid markers"
  fi

  if ! sed -n '/XQ_SQUAD_MANAGED_START/,/XQ_SQUAD_MANAGED_END/p' "$DIST_DIR/AGENTS.md" |
    grep -q 'Agent Lead'; then
    error "AGENTS.md managed section is missing the Agent Lead contract"
  fi
fi

# Validate JSON
find "$DIST_DIR" -type f -name '*.json' -print0 | while IFS= read -r -d '' f; do
  if ! node -e "JSON.parse(require('fs').readFileSync('$f','utf8'))" 2>/dev/null; then
    error "invalid JSON: $f"
  fi
done

# Validate squad.json against schema
if [[ -f "$DIST_DIR/.squad/squad.json" && -f "$DIST_DIR/.squad/schemas/squad-config.schema.json" ]]; then
  node "${REPO_ROOT}/scripts/validate-squad-config.mjs" "$DIST_DIR/.squad/schemas/squad-config.schema.json" "$DIST_DIR/.squad/squad.json" || error "squad.json does not validate against squad-config.schema.json"
fi

# v4 worktree helpers: import sanity
if command -v node >/dev/null 2>&1; then
  if ! SQ_DIST="$DIST_DIR" node --input-type=module - 2>/dev/null <<'NODE'
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const dist = process.env.SQ_DIST;
const load = (rel) => import(pathToFileURL(path.join(dist, rel)).href);
const wt = await load('.squad/scripts/worktree.mjs');
const cl = await load('.squad/scripts/cleanup.mjs');
if (typeof wt.createTaskWorktree !== 'function') throw new Error('missing createTaskWorktree');
if (typeof cl.runCleanup !== 'function') throw new Error('missing runCleanup');
NODE
  then
    error "v4 worktree helpers fail import/export sanity"
  fi
fi

# retired.json: every entry names exactly one of path/prefix, a semver
# "since" and a reason, and nothing it retires is still shipped.
if [[ -f "$DIST_DIR/.squad/retired.json" ]]; then
  if ! SQ_DIST="$DIST_DIR" node --input-type=module - <<'NODE'
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
const dist = process.env.SQ_DIST;
const m = JSON.parse(readFileSync(path.join(dist, '.squad/retired.json'), 'utf8'));
const shipVersion = JSON.parse(readFileSync(path.join(dist, '.squad/squad.json'), 'utf8')).version;
const parseSemver = (s) => s.split('.').map((n) => Number(n));
const semverLt = (a, b) => {
  const A = parseSemver(a);
  const B = parseSemver(b);
  for (let i = 0; i < 3; i += 1) {
    if (A[i] !== B[i]) return A[i] < B[i];
  }
  return false;
};
const errs = [];
if (m.version !== 1) errs.push('version must be 1');
if (!Array.isArray(m.retired)) errs.push('retired must be an array');
const files = [];
const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); e.isDirectory() ? walk(p) : files.push(path.relative(dist, p).split(path.sep).join('/')); } };
walk(dist);
for (const [i, e] of (m.retired || []).entries()) {
  const at = `retired[${i}]`;
  if (('path' in e) === ('prefix' in e)) errs.push(`${at}: needs exactly one of path or prefix`);
  if (!/^\d+\.\d+\.\d+$/.test(e.since || '')) errs.push(`${at}: since must be X.Y.Z`);
  if (typeof e.reason !== 'string' || !e.reason) errs.push(`${at}: reason required`);
  const futureRetirement = semverLt(shipVersion, e.since);
  if (e.path && existsSync(path.join(dist, e.path)) && !futureRetirement) errs.push(`${at}: ${e.path} is still shipped`);
  if (e.prefix && files.some((f) => f.startsWith(e.prefix)) && !futureRetirement) errs.push(`${at}: files under ${e.prefix} are still shipped`);
}
for (const x of errs) console.error(`retired.json: ${x}`);
process.exit(errs.length ? 1 : 0);
NODE
  then
    error ".squad/retired.json is invalid"
  fi
fi

# Relative links in the repository docs resolve (history docs under
# docs/ideas/ and tasks/ are excluded).
if ! SQ_ROOT="$REPO_ROOT" node --input-type=module - <<'NODE'
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
const root = process.env.SQ_ROOT;
const docs = ['README.md', 'CHANGELOG.md', 'CONTRIBUTING.md'];
for (const dir of ['docs', 'docs/archive']) {
  if (!existsSync(path.join(root, dir))) continue;
  for (const f of readdirSync(path.join(root, dir))) if (f.endsWith('.md')) docs.push(`${dir}/${f}`);
}
let bad = 0;
for (const rel of docs) {
  const file = path.join(root, rel);
  if (!existsSync(file)) continue;
  const text = readFileSync(file, 'utf8').replace(/^(```|~~~)[\s\S]*?^\1/gm, '').replace(/`[^`\n]*`/g, '');
  for (const [, target] of text.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    if (/^([a-z]+:|#|\/)/i.test(target)) continue;
    const dest = decodeURIComponent(target.split('#')[0]);
    if (dest && !existsSync(path.resolve(path.dirname(file), dest))) {
      console.error(`${rel}: broken relative link ${target}`);
      bad++;
    }
  }
}
process.exit(bad ? 1 : 0);
NODE
then
  error "repository docs contain broken relative links"
fi

# README version pins (release-asset URLs, --version flags, archive names)
# must track squad.json release_tag, in both the root README and the
# consumer-facing .squad/README.md. On a version bump the README snippets
# are updated in the same change; this runs before tagging in the release
# workflow, so a stale pin blocks the release instead of shipping it.
if [[ -f "$DIST_DIR/.squad/squad.json" ]]; then
  RELEASE_TAG="$(sed -n 's/.*"release_tag"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$DIST_DIR/.squad/squad.json")"
  if [[ -n "$RELEASE_TAG" ]]; then
    for readme in "$REPO_ROOT/README.md" "$DIST_DIR/.squad/README.md"; do
      [[ -f "$readme" ]] || continue
      while IFS= read -r pin; do
        [[ -z "$pin" ]] && continue
        [[ "$pin" == "$RELEASE_TAG" ]] || \
          error "${readme#"$REPO_ROOT"/} pins $pin but squad.json release_tag is $RELEASE_TAG — sync README version snippets on version bump"
      done < <(grep -oE 'v[0-9]+\.[0-9]+\.[0-9]+' "$readme" | sort -u)
    done
  fi
fi

# No forbidden executables in distribution
find "$DIST_DIR" -type f \( -name '*.py' -o -name '*.rb' -o -name '*.pl' -o -name '*.exe' -o -name '*.bin' \) -print | while read -r f; do
  error "forbidden executable file in distribution: $f"
done

# Ensure source-only files are not in distribution
for forbidden in install.sh update.sh bootstrap-project.sh scripts tests .git .gitignore README.md CHANGELOG.md CONTRIBUTING.md; do
  if [[ -e "$DIST_DIR/$forbidden" ]]; then
    error "source-only file in distribution: $forbidden"
  fi
done

if [[ "$errors" -gt 0 ]]; then
  echo "Validation failed with $errors error(s)" >&2
  exit 1
fi

echo "Distribution validation passed"
