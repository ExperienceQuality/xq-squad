#!/usr/bin/env bash
# Cursor adapter install/upgrade for v4.1.0.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP_BASE="$(mktemp -d)"
trap 'rm -rf "$TMP_BASE"' EXIT
fail() { echo "FAIL: $1" >&2; exit 1; }
state_has() { node -e "process.exit(JSON.parse(require('fs').readFileSync('$1/.squad/install-state.json','utf8')).managed_files['$2'] ? 0 : 1)"; }

REL="$TMP_BASE/releases"
bash "$REPO_ROOT/scripts/package-release.sh" --version v4.1.0 --output "$REL" >/dev/null
bash "$REPO_ROOT/scripts/package-release.sh" --version v4.1.0 --output "$TMP_BASE/again" >/dev/null
cmp -s "$REL/squad-v4.1.0.tar.gz.sha256" "$TMP_BASE/again/squad-v4.1.0.tar.gz.sha256" || fail "packaging is not deterministic"
LISTING="$(tar -tzf "$REL/squad-v4.1.0.tar.gz")"
for f in .cursor/rules/xq-squad.mdc .cursor/agents/dev.md .cursor/agents/test.md .cursor/skills/xq-run/SKILL.md .squad/scripts/worktree.mjs .squad/retired.json .squad/project-workflow.md; do
  printf '%s\n' "$LISTING" | grep -qx "$f" || fail "archive missing $f"
done
printf '%s\n' "$LISTING" | grep -qx '.cursor/hooks.json' && fail "v4 archive must not ship hooks.json"
printf '%s\n' "$LISTING" | grep -q '^\.devin/' && fail "archive ships .devin/"
printf '%s\n' "$LISTING" | grep -q 'agents/lead.md' && fail "v4.1.0 archive must not ship lead.md"
printf '%s\n' "$LISTING" | grep -qx 'bootstrap-project.sh' && fail "tarball must stay distribution-only"
printf '%s\n' "$LISTING" | grep -qx 'install.sh' && fail "tarball must not ship install.sh"

install_v() { bash "$REPO_ROOT/install.sh" --target "$1" --version "$2" --archive "$REL/squad-$2.tar.gz" --checksum "$REL/squad-$2.tar.gz.sha256"; }

# Fresh install preserves consumer-owned Cursor files.
C1="$TMP_BASE/c1"; mkdir -p "$C1/.cursor/rules" "$C1/.cursor/agents"; git -C "$C1" init -q
printf -- '---\ndescription: team\nalwaysApply: true\n---\nteam rule\n' > "$C1/.cursor/rules/team.mdc"
printf 'consumer dev\n' > "$C1/.cursor/agents/dev.md"
OUT="$(install_v "$C1" v4.1.0)"
grep -q 'team rule' "$C1/.cursor/rules/team.mdc" || fail "consumer rule changed"
[ "$(cat "$C1/.cursor/agents/dev.md")" = "consumer dev" ] || fail "consumer agent overwritten"
state_has "$C1" .cursor/agents/dev.md && fail "kept consumer file recorded as managed"
state_has "$C1" .cursor/agents/test.md || fail ".cursor test agent not tracked"
[ -e "$C1/.cursor/hooks.json" ] && fail "v4 install wrote hooks.json"
[ -f "$C1/.cursor/skills/xq-run/SKILL.md" ] || fail "xq-run skill missing"
[ -f "$C1/.squad/project-workflow.md" ] || fail "project-workflow.md missing after install"
state_has "$C1" .squad/project-workflow.md || fail "project-workflow.md not registered in install-state"
grep -q '"version": "4.1.0"' "$C1/.squad/install-state.json" || fail "install-state version"
node "$REPO_ROOT/scripts/validate-cursor-adapter.mjs" "$REPO_ROOT/distribution" || fail "adapter invalid"

echo "install-cursor tests passed"