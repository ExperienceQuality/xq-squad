#!/bin/sh
# POSIX sh compatible: may be executed as `sh update.sh`, `bash update.sh`,
# or piped via `curl ... | sh -s -- ...`.
set -eu
(set -o pipefail 2>/dev/null) || true

VERSION=""
TARGET=""
REPO="ExperienceQuality/xq-squad"
ASSUME_YES=false
RETIRED_FLAG=""
ALLOW_DOWNGRADE=false
LOCAL_ARCHIVE=""
LOCAL_CHECKSUM=""
RUNTIME=""

usage() {
  echo "Usage: update.sh --target PATH --version vX.Y.Z [--runtime cursor|codex|both] [--repo OWNER/REPO] [--archive PATH] [--checksum PATH] [--yes] [--remove-retired|--keep-retired] [--allow-downgrade]"
  exit 2
}

while [ $# -gt 0 ]; do
  case "$1" in
    --target) TARGET="$2"; shift 2 ;;
    --version) VERSION="$2"; shift 2 ;;
    --runtime) RUNTIME="$2"; shift 2 ;;
    --repo) REPO="$2"; shift 2 ;;
    --archive) LOCAL_ARCHIVE="$2"; shift 2 ;;
    --checksum) LOCAL_CHECKSUM="$2"; shift 2 ;;
    --yes) ASSUME_YES=true; shift ;;
    --remove-retired|--keep-retired)
      [ -z "$RETIRED_FLAG" ] || [ "$RETIRED_FLAG" = "$1" ] || { echo "Error: --remove-retired and --keep-retired are mutually exclusive" >&2; exit 2; }
      RETIRED_FLAG="$1"; shift ;;
    --allow-downgrade) ALLOW_DOWNGRADE=true; shift ;;
    -h|--help) usage ;;
    *) echo "Unknown option: $1" >&2; usage ;;
  esac
done

if [ -n "$RUNTIME" ]; then
  case "$RUNTIME" in
    cursor|codex|both) ;;
    *) echo "Error: --runtime must be cursor|codex|both, got $RUNTIME" >&2; exit 1 ;;
  esac
fi

if [ -z "$TARGET" ] || [ -z "$VERSION" ]; then
  echo "Error: --target and --version are required" >&2
  usage
fi

if ! echo "$VERSION" | grep -Eq '^v[0-9]+\.[0-9]+\.[0-9]+$'; then
  echo "Error: version must match vX.Y.Z, got $VERSION" >&2
  exit 1
fi

TARGET="$(cd "$TARGET" && pwd)"
ARCHIVE_NAME="squad-${VERSION}.tar.gz"
CHECKSUM_NAME="${ARCHIVE_NAME}.sha256"

error() {
  echo "Error: $1" >&2
  exit 1
}

# Node 22+ runs the upgrade helpers and the Cursor hooks; refuse before
# touching anything.
NODE_FOUND="none"
if command -v node >/dev/null 2>&1; then
  NODE_FOUND="$(node --version 2>/dev/null || echo unknown)"
fi
NODE_MAJOR="$(printf '%s' "$NODE_FOUND" | sed -n 's/^v\([0-9][0-9]*\)\..*/\1/p')"
if [ -z "$NODE_MAJOR" ] || [ "$NODE_MAJOR" -lt 22 ]; then
  echo "XQ Squad: Node.js 22 or newer is required (found $NODE_FOUND). Install Node 22+ and rerun update.sh." >&2
  exit 1
fi

for cmd in git curl tar; do
  command -v "$cmd" >/dev/null 2>&1 || error "required command not found: $cmd"
done

sha256_file() {
  if command -v shasum >/dev/null 2>&1; then shasum -a 256 "$1" | awk '{print $1}';
  elif command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | awk '{print $1}';
  elif command -v openssl >/dev/null 2>&1; then openssl dgst -sha256 "$1" | awk '{print $NF}';
  else error "no SHA-256 tool found (need shasum, sha256sum, or openssl)"; fi
}

[ -d "$TARGET" ] || error "target directory does not exist: $TARGET"
[ -d "$TARGET/.git" ] || error "target is not a git repository: $TARGET"

STATE_FILE="$TARGET/.squad/install-state.json"
[ -f "$STATE_FILE" ] || error "no existing squad installation found; use install.sh"

CURRENT_VERSION="$(node -e "console.log(JSON.parse(require('fs').readFileSync(process.argv[1],'utf8')).version)" "$STATE_FILE")"
VERSION_ORDER="$(node -e "
const p = (v) => v.replace(/^v/, '').split('.').map(Number);
const [a, b] = [p(process.argv[1]), p(process.argv[2])];
const d = a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
console.log(d < 0 ? 'older' : d > 0 ? 'newer' : 'same');
" "$VERSION" "$CURRENT_VERSION")"

CURRENT_RUNTIME="$(node -e "const s=JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'));process.stdout.write(s.runtime||'cursor')" "$STATE_FILE")"

if [ "$VERSION_ORDER" = "same" ]; then
  if [ "$RETIRED_FLAG" = "--remove-retired" ]; then
    INSTALLED_UPGRADE="$TARGET/.squad/scripts/upgrade-managed.mjs"
    [ -f "$INSTALLED_UPGRADE" ] || error "installed .squad/scripts/upgrade-managed.mjs not found; reinstall with install.sh"
    echo "Already at $VERSION; removing unmodified retired files."
    node "$INSTALLED_UPGRADE" --retired-only "$TARGET" --retired=remove
    exit 0
  fi
  # Same version + explicit --runtime change (e.g. cursor -> both) continues.
  if [ -n "$RUNTIME" ] && [ "$RUNTIME" != "$CURRENT_RUNTIME" ]; then
    echo "Already at $VERSION; switching runtime $CURRENT_RUNTIME -> $RUNTIME."
  else
    # An install made without Node 22+ has no squad hooks; rerunning update.sh
    # at the same version installs them when the release still ships hooks.json.
    _release_ships_hooks=false
    if [ -n "$LOCAL_ARCHIVE" ] && [ -f "$LOCAL_ARCHIVE" ]; then
      if tar -tzf "$LOCAL_ARCHIVE" 2>/dev/null | grep -qE '^\.(cursor|codex)/hooks\.json$'; then
        _release_ships_hooks=true
      fi
    elif [ -f "$TARGET/.squad/squad.json" ]; then
      if ! node -e "
        const p = (JSON.parse(require('fs').readFileSync(process.argv[1], 'utf8')).version || '0')
          .replace(/^v/, '').split('.').map(Number);
        process.exit(p[0] >= 4 ? 1 : 0);
      " "$TARGET/.squad/squad.json" 2>/dev/null; then
        _release_ships_hooks=false
      else
        _release_ships_hooks=true
      fi
    fi
    _need_hooks=false
    if [ "$_release_ships_hooks" = true ]; then
      case "${RUNTIME:-$CURRENT_RUNTIME}" in
        cursor|both)
          if ! { [ -f "$TARGET/.cursor/hooks.json" ] && grep -q 'xq-squad-' "$TARGET/.cursor/hooks.json"; }; then
            _need_hooks=true
          fi
          ;;
      esac
      case "${RUNTIME:-$CURRENT_RUNTIME}" in
        codex|both)
          if ! { [ -f "$TARGET/.codex/hooks.json" ] && grep -q 'xq-squad-' "$TARGET/.codex/hooks.json"; }; then
            _need_hooks=true
          fi
          ;;
      esac
    fi
    if [ "$_need_hooks" = true ]; then
      echo "Already at $VERSION, but squad runtime hooks are not installed; installing them."
    else
      echo "Already at $VERSION. No update needed."
      exit 0
    fi
  fi
fi

if [ "$VERSION_ORDER" = "older" ] && [ "$ALLOW_DOWNGRADE" != true ]; then
  error "refusing to downgrade from $CURRENT_VERSION to ${VERSION#v}; pass --allow-downgrade to proceed"
fi

# Preflight: git state. Untracked files and uncommitted changes outside the
# squad-managed paths (AGENTS.md, .squad/, .cursor/, and .devin/ from 1.x
# installs, which may be removed as retired) trigger a note only. Dirty
# paths that overlap squad files require confirmation (or --yes).
DIRTY_PATHS="$(git -C "$TARGET" status --porcelain --untracked-files=no 2>/dev/null | sed -e 's/^...//' -e 's/.* -> //' -e 's/^"//' -e 's/"$//' || true)"
if [ -n "$DIRTY_PATHS" ]; then
  OVERLAP="$(printf '%s\n' "$DIRTY_PATHS" | grep -E '^(AGENTS\.md|\.devin/|\.squad/|\.cursor/|\.codex/|\.agents/)' || true)"
  if [ -z "$OVERLAP" ]; then
    echo "Note: uncommitted changes exist outside squad-managed paths; proceeding."
  else
    echo "Warning: uncommitted changes overlap squad-managed paths:" >&2
    printf '%s\n' "$OVERLAP" | sed 's/^/  /' >&2
    if [ "$ASSUME_YES" = true ]; then
      :
    elif [ -t 0 ]; then
      printf '%s' "Continue? [y/N] "
      read -r confirm || true
      case "$confirm" in
        y|Y) ;;
        *) error "update cancelled by user" ;;
      esac
    else
      error "uncommitted changes overlap squad-managed paths and stdin is not interactive; commit them or pass --yes to proceed"
    fi
  fi
fi

# Download
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

if [ -n "$LOCAL_ARCHIVE" ] && [ -n "$LOCAL_CHECKSUM" ]; then
  cp "$LOCAL_ARCHIVE" "$TMP_DIR/$ARCHIVE_NAME"
  cp "$LOCAL_CHECKSUM" "$TMP_DIR/$CHECKSUM_NAME"
else
  RELEASE_URL="https://github.com/${REPO}/releases/download/${VERSION}/${ARCHIVE_NAME}"
  CHECKSUM_URL="https://github.com/${REPO}/releases/download/${VERSION}/${CHECKSUM_NAME}"

  echo "Downloading ${ARCHIVE_NAME}..."
  if ! curl -fsL "$RELEASE_URL" -o "$TMP_DIR/$ARCHIVE_NAME"; then
    error "failed to download archive from $RELEASE_URL"
  fi
  if ! curl -fsL "$CHECKSUM_URL" -o "$TMP_DIR/$CHECKSUM_NAME"; then
    error "failed to download checksum from $CHECKSUM_URL"
  fi
fi

EXPECTED="$(cat "$TMP_DIR/$CHECKSUM_NAME" | tr -d ' \n' | awk '{print $1}')"
ACTUAL="$(sha256_file "$TMP_DIR/$ARCHIVE_NAME")"
[ "$EXPECTED" = "$ACTUAL" ] || error "checksum mismatch"

# Extract new release. Resolve to the physical path so the helper scripts'
# main-module check (import.meta.url vs argv[1]) works on symlinked temp dirs.
NEW_DIR="$(cd "$(mktemp -d)" && pwd -P)"
trap 'rm -rf "$TMP_DIR" "$NEW_DIR"' EXIT
tar -xzf "$TMP_DIR/$ARCHIVE_NAME" -C "$NEW_DIR"

# Run three-way merge using the helper shipped inside the new release so a
# piped updater is self-contained.
UPGRADE_MANAGED="$NEW_DIR/.squad/scripts/upgrade-managed.mjs"
[ -f "$UPGRADE_MANAGED" ] || error "archive missing .squad/scripts/upgrade-managed.mjs"

# Retired files (shipped before, no longer shipped). Unmodified ones are
# removed only with consent: --remove-retired or --yes, or "y" on /dev/tty.
# Without a terminal and without a flag they are kept.
RETIRED_POLICY=keep
if [ "$RETIRED_FLAG" = "--remove-retired" ]; then
  RETIRED_POLICY=remove
elif [ "$RETIRED_FLAG" = "--keep-retired" ]; then
  RETIRED_POLICY=keep
elif [ "$ASSUME_YES" = true ]; then
  RETIRED_POLICY=remove
elif (: </dev/tty) 2>/dev/null; then
  RETIRED_COUNT="$(node "$UPGRADE_MANAGED" "$TARGET" "$NEW_DIR" "$VERSION" --list-retired | grep -c '"state":"unmodified"' || true)"
  if [ "${RETIRED_COUNT:-0}" -gt 0 ]; then
    printf 'Remove %s unmodified retired file(s)? [y/N] ' "$RETIRED_COUNT" >/dev/tty
    answer=""
    read -r answer </dev/tty || true
    case "$answer" in
      y|Y|yes|YES) RETIRED_POLICY=remove ;;
    esac
  fi
fi

# Preserve install-state runtime unless --runtime overrides.
if [ -z "$RUNTIME" ]; then
  RUNTIME="$CURRENT_RUNTIME"
fi

node "$UPGRADE_MANAGED" "$TARGET" "$NEW_DIR" "$VERSION" --retired="$RETIRED_POLICY" --runtime="$RUNTIME"

echo "XQ Squad updated to $VERSION in $TARGET (runtime=$RUNTIME)"
if [ "$RUNTIME" = "codex" ] || [ "$RUNTIME" = "both" ]; then
  echo "XQ Squad: Codex hooks require trusting the project and reviewing each hook hash in Codex before they run (fail-open until trusted)."
fi
