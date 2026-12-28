#!/usr/bin/env bash
# Node.js 22 floor: update.sh refuses Node <22; v4 installs without Cursor hooks.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP_BASE="$(mktemp -d)"
trap 'rm -rf "$TMP_BASE"' EXIT
fail() { echo "FAIL: $1" >&2; exit 1; }
BASH_BIN="$(command -v bash)"

REL="$TMP_BASE/rel"
for v in v4.0.0 v4.0.1 v4.1.0; do bash "$REPO_ROOT/scripts/package-release.sh" --version "$v" --output "$REL" >/dev/null; done

FAKE20="$TMP_BASE/node20"; mkdir -p "$FAKE20"
printf '#!/bin/sh\n[ "$1" = --version ] && { echo v20.11.1; exit 0; }\nexit 1\n' > "$FAKE20/node"
chmod +x "$FAKE20/node"

install_v() { bash "$REPO_ROOT/install.sh" --target "$1" --version "$2" --archive "$REL/squad-$2.tar.gz" --checksum "$REL/squad-$2.tar.gz.sha256" "${@:3}"; }
update_v() { bash "$REPO_ROOT/update.sh" --target "$1" --version "$2" --archive "$REL/squad-$2.tar.gz" --checksum "$REL/squad-$2.tar.gz.sha256" "${@:3}"; }
new_repo() { mkdir -p "$1"; git -C "$1" init -q; }

C="$TMP_BASE/upd"; new_repo "$C"; install_v "$C" v4.0.0 >/dev/null
if PATH="$FAKE20:$PATH" update_v "$C" v4.1.0 >"$TMP_BASE/o" 2>"$TMP_BASE/e"; then fail "update.sh ran with Node 20"; fi
grep -q 'Node.js 22 or newer is required' "$TMP_BASE/e" || fail "Node 20 guard message"

C="$TMP_BASE/inst"; new_repo "$C"
install_v "$C" v4.0.0 >/dev/null
[ -f "$C/.cursor/agents/dev.md" ] && [ -f "$C/.squad/squad.json" ] || fail "install failed"
[ -e "$C/.cursor/hooks.json" ] && fail "v4 must not install hooks.json"
grep -q '"memory_schema_version": "2.0.0"' "$C/.squad/install-state.json" || fail "memory_schema_version"

git -C "$C" add -A && git -C "$C" -c user.email=t@t -c user.name=t commit -qm init
if update_v "$C" v3.1.0 >/dev/null 2>"$TMP_BASE/e"; then fail "downgrade allowed without flag"; fi
grep -q 'refusing to downgrade' "$TMP_BASE/e" || fail "downgrade message"

echo "node-floor tests passed"
