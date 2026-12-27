#!/usr/bin/env bash
# Mocked Cursor Project store tests for bootstrap-project.sh.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP_BASE="$(mktemp -d)"
trap 'rm -rf "$TMP_BASE"' EXIT
fail() { echo "FAIL: $1" >&2; exit 1; }

DIST_VERSION="$(sed -n 's/.*"version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$REPO_ROOT/distribution/.squad/squad.json")"
DIST_TAG="v${DIST_VERSION}"
REL="$TMP_BASE/releases"
bash "$REPO_ROOT/scripts/package-release.sh" --version "$DIST_TAG" --output "$REL" >/dev/null
ARCH="$REL/squad-${DIST_TAG}.tar.gz"
SUM="$ARCH.sha256"

boot() {
  sh "$REPO_ROOT/bootstrap-project.sh" \
    --version "$DIST_TAG" \
    --archive "$ARCH" \
    --checksum "$SUM" \
    "$@"
}

make_store() {
  local d="$1"
  mkdir -p "$d"
  printf 'keep me\n' > "$d/preferences.md"
  printf 'notes stay\n' > "$d/notes.md"
}

for SCOPE in user project; do
  STORE="$TMP_BASE/store-$SCOPE"
  make_store "$STORE"

  # dry-run writes nothing
  boot --scope "$SCOPE" --store-dir "$STORE" --dry-run >"$TMP_BASE/dry.out"
  [ ! -e "$STORE/workflows/xq-squad.md" ] || fail "$SCOPE dry-run wrote workflow"
  grep -q 'keep me' "$STORE/preferences.md" || fail "$SCOPE dry-run changed preferences"
  grep -qx 'notes stay' "$STORE/notes.md" || fail "$SCOPE dry-run changed notes"

  # first install
  boot --scope "$SCOPE" --store-dir "$STORE" >"$TMP_BASE/install.out"
  [ -f "$STORE/workflows/xq-squad.md" ] || fail "$SCOPE install missing workflow"
  cmp -s "$STORE/workflows/xq-squad.md" "$REPO_ROOT/distribution/.squad/project-workflow.md" || fail "$SCOPE workflow mismatch"
  grep -q 'keep me' "$STORE/preferences.md" || fail "$SCOPE lost preference content"
  grep -q 'XQ_SQUAD_MANAGED_START' "$STORE/preferences.md" || fail "$SCOPE missing managed start"
  grep -qx 'notes stay' "$STORE/notes.md" || fail "$SCOPE notes changed"
  [ -f "$STORE/workflows/.xq-squad-bootstrap" ] || fail "$SCOPE missing state"

  # identical rerun
  cp "$STORE/preferences.md" "$TMP_BASE/prefs-$SCOPE"
  boot --scope "$SCOPE" --store-dir "$STORE" >"$TMP_BASE/rerun.out"
  cmp -s "$STORE/preferences.md" "$TMP_BASE/prefs-$SCOPE" || fail "$SCOPE rerun changed preferences"

  # user-edited workflow conflict
  printf 'local edit\n' >> "$STORE/workflows/xq-squad.md"
  if boot --scope "$SCOPE" --store-dir "$STORE" >"$TMP_BASE/conflict.out" 2>"$TMP_BASE/conflict.err"; then
    fail "$SCOPE conflict should exit non-zero"
  fi
  grep -q 'local edit' "$STORE/workflows/xq-squad.md" || fail "$SCOPE conflict overwrote user workflow"
  [ -f "$STORE/workflows/xq-squad.md.squad-upstream" ] || fail "$SCOPE conflict missing upstream file"

  # restore managed workflow for later checks
  cp "$REPO_ROOT/distribution/.squad/project-workflow.md" "$STORE/workflows/xq-squad.md"
done

# upgrade: second archive with changed workflow bytes
UP_TAG="v9.9.9"
UP_DIR="$TMP_BASE/up"
mkdir -p "$UP_DIR"
tar -xzf "$ARCH" -C "$UP_DIR"
printf '\n# upgrade marker\n' >> "$UP_DIR/.squad/project-workflow.md"
(
  cd "$UP_DIR"
  find . -type f | sed 's|^\./||' | LC_ALL=C sort > "$TMP_BASE/up-files"
  tar -cf - -T "$TMP_BASE/up-files" | gzip -n > "$TMP_BASE/squad-${UP_TAG}.tar.gz"
)
if command -v shasum >/dev/null 2>&1; then
  shasum -a 256 "$TMP_BASE/squad-${UP_TAG}.tar.gz" | awk '{print $1}' > "$TMP_BASE/squad-${UP_TAG}.tar.gz.sha256"
else
  sha256sum "$TMP_BASE/squad-${UP_TAG}.tar.gz" | awk '{print $1}' > "$TMP_BASE/squad-${UP_TAG}.tar.gz.sha256"
fi

STORE="$TMP_BASE/store-upgrade"
make_store "$STORE"
boot --scope user --store-dir "$STORE" >/dev/null
sh "$REPO_ROOT/bootstrap-project.sh" \
  --scope user --store-dir "$STORE" --version "$UP_TAG" \
  --archive "$TMP_BASE/squad-${UP_TAG}.tar.gz" \
  --checksum "$TMP_BASE/squad-${UP_TAG}.tar.gz.sha256" >/dev/null
grep -q 'upgrade marker' "$STORE/workflows/xq-squad.md" || fail "upgrade did not refresh workflow"
grep -q "version:${UP_TAG}" "$STORE/preferences.md" || fail "upgrade did not refresh preferences version"

# missing store
if boot --scope user --store-dir "$TMP_BASE/no-such-store" >"$TMP_BASE/miss.out" 2>"$TMP_BASE/miss.err"; then
  fail "missing store should fail"
fi
grep -q 'store directory does not exist' "$TMP_BASE/miss.err" || fail "missing store message"
[ ! -d "$TMP_BASE/no-such-store" ] || fail "missing store was created"

# malformed preferences markers
STORE="$TMP_BASE/store-malformed"
make_store "$STORE"
printf '<!-- XQ_SQUAD_MANAGED_START version:v0.0.0 -->\nno end\n' > "$STORE/preferences.md"
if boot --scope project --store-dir "$STORE" >"$TMP_BASE/mal.out" 2>"$TMP_BASE/mal.err"; then
  fail "malformed markers should fail"
fi
grep -q 'no end' "$STORE/preferences.md" || fail "malformed prefs overwritten"
[ ! -e "$STORE/workflows/xq-squad.md" ] || fail "malformed prefs still wrote workflow"

# checksum mismatch
STORE="$TMP_BASE/store-sum"
make_store "$STORE"
printf 'deadbeef\n' > "$TMP_BASE/bad.sha256"
if sh "$REPO_ROOT/bootstrap-project.sh" --scope user --store-dir "$STORE" --version "$DIST_TAG" --archive "$ARCH" --checksum "$TMP_BASE/bad.sha256" >"$TMP_BASE/sum.out" 2>"$TMP_BASE/sum.err"; then
  fail "checksum mismatch should fail"
fi
grep -q 'checksum mismatch' "$TMP_BASE/sum.err" || fail "checksum mismatch message"
[ ! -e "$STORE/workflows/xq-squad.md" ] || fail "checksum mismatch wrote files"

# invalid args
if sh "$REPO_ROOT/bootstrap-project.sh" --scope nope --version "$DIST_TAG" >"$TMP_BASE/arg.out" 2>"$TMP_BASE/arg.err"; then
  fail "invalid scope should fail"
fi

# piped execution for both scopes
for SCOPE in user project; do
  STORE="$TMP_BASE/pipe-$SCOPE"
  make_store "$STORE"
  cat "$REPO_ROOT/bootstrap-project.sh" | sh -s -- \
    --scope "$SCOPE" --store-dir "$STORE" --version "$DIST_TAG" \
    --archive "$ARCH" --checksum "$SUM" >/dev/null
  [ -f "$STORE/workflows/xq-squad.md" ] || fail "piped $SCOPE install failed"
done

# env override
STORE="$TMP_BASE/env-store"
make_store "$STORE"
XQ_SQUAD_STORE_DIR="$STORE" sh "$REPO_ROOT/bootstrap-project.sh" \
  --scope user --version "$DIST_TAG" --archive "$ARCH" --checksum "$SUM" >/dev/null
[ -f "$STORE/workflows/xq-squad.md" ] || fail "env store override failed"

echo "bootstrap-project tests passed"
