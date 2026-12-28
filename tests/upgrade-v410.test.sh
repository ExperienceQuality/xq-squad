#!/usr/bin/env bash
# Direct upgrades from tagged releases to v4.1.0 using published assets.
# CI does not fetch git tags; this test downloads release install.sh + tarball.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP_BASE="$(mktemp -d)"
trap 'rm -rf "$TMP_BASE"' EXIT
fail() { echo "FAIL: $1" >&2; exit 1; }

NEW_REL="$TMP_BASE/new"
bash "$REPO_ROOT/scripts/package-release.sh" --version v4.1.0 --output "$NEW_REL" >/dev/null
NEW_ARCH="$NEW_REL/squad-v4.1.0.tar.gz"
NEW_SUM="$NEW_ARCH.sha256"

CACHE="$TMP_BASE/old"
mkdir -p "$CACHE"
fetch_old() {
  local tag="$1"
  local dir="$CACHE/$tag"
  mkdir -p "$dir"
  local base="https://github.com/ExperienceQuality/xq-squad/releases/download/$tag"
  curl -fsL "$base/install.sh" -o "$dir/install.sh" || fail "download install.sh $tag"
  curl -fsL "$base/squad-$tag.tar.gz" -o "$dir/squad-$tag.tar.gz" || fail "download tarball $tag"
  curl -fsL "$base/squad-$tag.tar.gz.sha256" -o "$dir/squad-$tag.tar.gz.sha256" || fail "download checksum $tag"
}

install_old() {
  local tag="$1" target="$2"
  mkdir -p "$target"
  git -C "$target" init -q
  case "$tag" in
    v3.1.0|v4.0.1)
      sh "$CACHE/$tag/install.sh" --target "$target" --version "$tag" \
        --archive "$CACHE/$tag/squad-$tag.tar.gz" \
        --checksum "$CACHE/$tag/squad-$tag.tar.gz.sha256" \
        --yes --runtime cursor >/dev/null
      ;;
    *)
      sh "$CACHE/$tag/install.sh" --target "$target" --version "$tag" \
        --archive "$CACHE/$tag/squad-$tag.tar.gz" \
        --checksum "$CACHE/$tag/squad-$tag.tar.gz.sha256" \
        --yes >/dev/null
      ;;
  esac
}

seed_consumer() {
  local t="$1"
  printf '\n## custom memory\nkeep me\n' >> "$t/.squad/MEMORY.md"
  mkdir -p "$t/.cursor/skills/local-keep"
  printf 'local keep\n' > "$t/.cursor/skills/local-keep/SKILL.md"
  printf '\nconsumer agents extra\n' >> "$t/AGENTS.md"
}

commit_all() {
  git -C "$1" add -A
  git -C "$1" -c user.email=t@t -c user.name=t commit -qm "$2"
}

# No controlling terminal, so default retired policy stays "keep".
notty() { if command -v setsid >/dev/null 2>&1; then setsid -w "$@"; else "$@"; fi; }

update_new() {
  notty bash "$REPO_ROOT/update.sh" --target "$1" --version v4.1.0 \
    --archive "$NEW_ARCH" --checksum "$NEW_SUM" "${@:2}"
}

state_version() {
  node -e "console.log(JSON.parse(require('fs').readFileSync(process.argv[1],'utf8')).version)" "$1/.squad/install-state.json"
}

assert_upgraded() {
  local t="$1" label="$2"
  [ "$(state_version "$t")" = "4.1.0" ] || fail "$label: version not 4.1.0"
  [ -f "$t/.squad/project-workflow.md" ] || fail "$label: project-workflow.md missing"
  cmp -s "$t/.squad/project-workflow.md" "$REPO_ROOT/distribution/.squad/project-workflow.md" || fail "$label: workflow mismatch"
  node -e '
    const fs = require("fs");
    const squad = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    const state = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
    if (squad.components?.workflows?.["project-workflow"]?.path !== "project-workflow.md") process.exit(1);
    if (!state.managed_files[".squad/project-workflow.md"]) process.exit(2);
    if (state.managed_files[".squad/MEMORY.md"]) process.exit(3);
  ' "$t/.squad/squad.json" "$t/.squad/install-state.json" || fail "$label: workflow/MEMORY registration"
  grep -q 'keep me' "$t/.squad/MEMORY.md" || fail "$label: MEMORY.md lost"
  [ ! -e "$t/.squad/MEMORY.md.squad-upstream" ] || fail "$label: MEMORY.md.squad-upstream written"
  [ "$(cat "$t/.cursor/skills/local-keep/SKILL.md")" = "local keep" ] || fail "$label: local-* skill lost"
  grep -q 'consumer agents extra' "$t/AGENTS.md" || fail "$label: custom AGENTS.md lost"
  grep -q 'XQ_SQUAD_MANAGED_START version:v4.1.0' "$t/AGENTS.md" || fail "$label: AGENTS marker not v4.1.0"
}

# Zero overlap between the new workflow and retired.json.
node -e '
  const retired = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).retired;
  for (const e of retired) {
    if (e.path === ".squad/project-workflow.md") process.exit(1);
    if (e.prefix && ".squad/project-workflow.md".startsWith(e.prefix)) process.exit(2);
  }
' "$REPO_ROOT/distribution/.squad/retired.json" || fail "project-workflow overlaps retired.json"

for tag in v2.1.0 v3.0.0 v3.1.0 v4.0.1; do
  fetch_old "$tag"
done

# --remove-retired upgrades from each baseline, with managed MEMORY.md.
for tag in v2.1.0 v3.0.0 v3.1.0 v4.0.1; do
  C="$TMP_BASE/rm-$tag"
  install_old "$tag" "$C"
  seed_consumer "$C"
  commit_all "$C" "$tag"
  update_new "$C" --remove-retired >"$TMP_BASE/rm-$tag.out" 2>"$TMP_BASE/rm-$tag.err" || {
    cat "$TMP_BASE/rm-$tag.out" "$TMP_BASE/rm-$tag.err" >&2
    fail "$tag --remove-retired upgrade failed"
  }
  assert_upgraded "$C" "$tag-remove"
  commit_all "$C" upgraded
  update_new "$C" --remove-retired | grep -q 'Already at v4.1.0' || fail "$tag: rerun not idempotent"
  assert_upgraded "$C" "$tag-rerun"
done

# Untracked MEMORY.md after v4.0.1 (the .github watchout).
C="$TMP_BASE/untracked"
install_old v4.0.1 "$C"
seed_consumer "$C"
node -e '
  const fs = require("fs");
  const f = process.argv[1];
  const s = JSON.parse(fs.readFileSync(f, "utf8"));
  delete s.managed_files[".squad/MEMORY.md"];
  fs.writeFileSync(f, JSON.stringify(s, null, 2) + "\n");
' "$C/.squad/install-state.json"
commit_all "$C" untracked
update_new "$C" --remove-retired >"$TMP_BASE/untracked.out" 2>"$TMP_BASE/untracked.err" || {
  cat "$TMP_BASE/untracked.out" "$TMP_BASE/untracked.err" >&2
  fail "untracked MEMORY.md upgrade failed"
}
assert_upgraded "$C" untracked

# Default upgrade keeps unmodified retired files.
C="$TMP_BASE/keep"
install_old v3.1.0 "$C"
seed_consumer "$C"
commit_all "$C" keep
[ -f "$C/.cursor/agents/analyst.md" ] || fail "v3.1.0 fixture missing analyst.md"
update_new "$C" >"$TMP_BASE/keep.out" 2>"$TMP_BASE/keep.err" || {
  cat "$TMP_BASE/keep.out" "$TMP_BASE/keep.err" >&2
  fail "default upgrade failed"
}
assert_upgraded "$C" default-keep
[ -f "$C/.cursor/agents/analyst.md" ] || fail "default upgrade removed unmodified retired file"
grep -q 'kept' "$TMP_BASE/keep.out" || fail "default upgrade missing kept notice"

# Modified retired files stay when --remove-retired is set.
C="$TMP_BASE/mod"
install_old v3.1.0 "$C"
seed_consumer "$C"
printf 'consumer edit\n' >> "$C/.cursor/agents/analyst.md"
commit_all "$C" modified
update_new "$C" --remove-retired >"$TMP_BASE/mod.out" 2>"$TMP_BASE/mod.err" || {
  cat "$TMP_BASE/mod.out" "$TMP_BASE/mod.err" >&2
  fail "modified retired upgrade failed"
}
assert_upgraded "$C" modified-retired
grep -q 'consumer edit' "$C/.cursor/agents/analyst.md" || fail "modified retired file touched"
grep -q 'modified' "$TMP_BASE/mod.out" || fail "modified retired notice missing"
[ ! -f "$C/.cursor/agents/implementer.md" ] || fail "unmodified retired files not removed"

# Consumer file at the new workflow path is preserved and reported.
C="$TMP_BASE/conflict"
install_old v4.0.1 "$C"
seed_consumer "$C"
printf 'my workflow\n' > "$C/.squad/project-workflow.md"
commit_all "$C" conflict
set +e
update_new "$C" --remove-retired >"$TMP_BASE/conflict.out" 2>"$TMP_BASE/conflict.err"
st=$?
set -e
[ "$st" -ne 0 ] || fail "workflow conflict should exit non-zero"
[ "$(cat "$C/.squad/project-workflow.md")" = "my workflow" ] || fail "conflict overwrote consumer workflow"
[ -f "$C/.squad/project-workflow.md.squad-upstream" ] || fail "conflict missing upstream workflow"
grep -q 'project-workflow.md' "$TMP_BASE/conflict.err" || fail "conflict not reported"
grep -q 'keep me' "$C/.squad/MEMORY.md" || fail "conflict upgrade lost MEMORY.md"

echo "upgrade-v410 tests passed"
