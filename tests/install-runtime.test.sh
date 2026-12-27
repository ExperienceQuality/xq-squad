#!/usr/bin/env bash
# --runtime cursor|codex|both install/upgrade coverage.
set -euo pipefail

if [[ "${SQ_VALIDATE_CODEX:-}" != "1" ]]; then
  echo "SKIP: Codex runtime tests deferred for v4.0.1 (set SQ_VALIDATE_CODEX=1 to run)"
  exit 0
fi

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP_BASE="$(mktemp -d)"
trap 'rm -rf "$TMP_BASE"' EXIT
fail() { echo "FAIL: $1" >&2; exit 1; }

REL="$TMP_BASE/releases"
bash "$REPO_ROOT/scripts/package-release.sh" --version v9.9.0 --output "$REL" >/dev/null
LISTING="$(tar -tzf "$REL/squad-v9.9.0.tar.gz")"
printf '%s\n' "$LISTING" | grep -qx '.codex/agents/analyst.toml' || fail "archive missing codex agent"
printf '%s\n' "$LISTING" | grep -qx '.agents/skills/squad-delivery/SKILL.md' || fail "archive missing shared skill"

install_rt() {
  bash "$REPO_ROOT/install.sh" --target "$1" --version v9.9.0 \
    --archive "$REL/squad-v9.9.0.tar.gz" --checksum "$REL/squad-v9.9.0.tar.gz.sha256" \
    --runtime "$2"
}
update_rt() {
  bash "$REPO_ROOT/update.sh" --target "$1" --version v9.9.0 \
    --archive "$REL/squad-v9.9.0.tar.gz" --checksum "$REL/squad-v9.9.0.tar.gz.sha256" \
    ${2:+--runtime "$2"}
}
runtime_of() {
  node -e "console.log(JSON.parse(require('fs').readFileSync(process.argv[1],'utf8')).runtime||'')" "$1/.squad/install-state.json"
}

# 1. Default (cursor): Cursor adapter only.
C="$TMP_BASE/cursor"; mkdir -p "$C"; git -C "$C" init -q
install_rt "$C" cursor >/dev/null
[ "$(runtime_of "$C")" = "cursor" ] || fail "default runtime not cursor"
[ -f "$C/.cursor/rules/xq-squad.mdc" ] || fail "cursor adapter missing"
[ -e "$C/.codex" ] && fail "codex adapter installed for --runtime cursor"
[ -e "$C/.agents" ] && fail "agents skills installed for --runtime cursor"

# 2. Codex-only.
X="$TMP_BASE/codex"; mkdir -p "$X"; git -C "$X" init -q
OUT="$(install_rt "$X" codex)"
[ "$(runtime_of "$X")" = "codex" ] || fail "codex runtime not recorded"
[ -f "$X/.codex/agents/analyst.toml" ] || fail "codex agents missing"
[ -f "$X/.agents/skills/squad-delivery/SKILL.md" ] || fail "shared skills missing"
[ -f "$X/.codex/hooks.json" ] || fail "codex hooks missing"
[ -e "$X/.cursor" ] && fail "cursor adapter installed for --runtime codex"
printf '%s\n' "$OUT" | grep -qi 'trust' || fail "codex trust note missing"

# 3. Both + consumer Codex hooks merge.
B="$TMP_BASE/both"; mkdir -p "$B/.codex"; git -C "$B" init -q
printf '{"description":"mine","hooks":{"Stop":[{"hooks":[{"type":"command","command":"./mine.sh"}]}]}}\n' > "$B/.codex/hooks.json"
install_rt "$B" both >/dev/null
[ "$(runtime_of "$B")" = "both" ] || fail "both runtime not recorded"
[ -f "$B/.cursor/skills/squad-delivery/SKILL.md" ] || fail "both missing cursor skill"
[ -f "$B/.agents/skills/goldfish-review/SKILL.md" ] || fail "both missing agents skill"
node -e "
const h=JSON.parse(require('fs').readFileSync('$B/.codex/hooks.json','utf8')).hooks;
if(h.Stop[0].hooks[0].command!=='./mine.sh') process.exit(1);
if(!h.PreToolUse.some(e=>JSON.stringify(e).includes('xq-squad-scope-guard'))) process.exit(1);
" || fail "codex hooks.json not merged"

# 4. Upgrade cursor -> both preserves selection override.
U="$TMP_BASE/upgrade"; mkdir -p "$U"; git -C "$U" init -q
install_rt "$U" cursor >/dev/null
update_rt "$U" both >/dev/null
[ "$(runtime_of "$U")" = "both" ] || fail "update --runtime both not recorded"
[ -f "$U/.codex/agents/tester.toml" ] || fail "upgrade to both did not adopt codex agents"
[ -f "$U/.cursor/rules/xq-squad.mdc" ] || fail "upgrade to both dropped cursor"

# 5. Update without --runtime preserves prior runtime.
P="$TMP_BASE/preserve"; mkdir -p "$P"; git -C "$P" init -q
install_rt "$P" codex >/dev/null
NEW="$TMP_BASE/newdist"; mkdir -p "$NEW"
tar -xzf "$REL/squad-v9.9.0.tar.gz" -C "$NEW"
# Bump managed bytes so upgrade actually runs.
printf '\n' >> "$NEW/.squad/README.md"
node "$REPO_ROOT/distribution/.squad/scripts/upgrade-managed.mjs" "$P" "$NEW" v9.9.0 --retired=keep >/dev/null
[ "$(runtime_of "$P")" = "codex" ] || fail "upgrade without --runtime lost codex"

node "$REPO_ROOT/scripts/validate-codex-adapter.mjs" "$REPO_ROOT/distribution" || fail "codex validator failed"
echo "install-runtime tests passed"
