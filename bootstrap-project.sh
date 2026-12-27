#!/bin/sh
# POSIX sh compatible: may be executed as `sh bootstrap-project.sh`,
# `bash bootstrap-project.sh`, or piped via `curl ... | sh -s -- ...`.
set -eu
(set -o pipefail 2>/dev/null) || true

VERSION=""
SCOPE=""
REPO="ExperienceQuality/xq-squad"
DRY_RUN=false
LOCAL_ARCHIVE=""
LOCAL_CHECKSUM=""
STORE_DIR_FLAG=""

usage() {
  echo "Usage: bootstrap-project.sh --scope user|project --version vX.Y.Z [--repo OWNER/REPO] [--archive PATH] [--checksum PATH] [--store-dir PATH] [--dry-run]"
  exit 2
}

while [ $# -gt 0 ]; do
  case "$1" in
    --scope) SCOPE="$2"; shift 2 ;;
    --version) VERSION="$2"; shift 2 ;;
    --repo) REPO="$2"; shift 2 ;;
    --archive) LOCAL_ARCHIVE="$2"; shift 2 ;;
    --checksum) LOCAL_CHECKSUM="$2"; shift 2 ;;
    --store-dir) STORE_DIR_FLAG="$2"; shift 2 ;;
    --dry-run) DRY_RUN=true; shift ;;
    -h|--help) usage ;;
    *) echo "Unknown option: $1" >&2; usage ;;
  esac
done

if [ -z "$SCOPE" ] || [ -z "$VERSION" ]; then
  echo "Error: --scope and --version are required" >&2
  usage
fi

case "$SCOPE" in
  user|project) ;;
  *) echo "Error: --scope must be user|project, got $SCOPE" >&2; exit 1 ;;
esac

if ! echo "$VERSION" | grep -Eq '^v[0-9]+\.[0-9]+\.[0-9]+$'; then
  echo "Error: version must match vX.Y.Z, got $VERSION" >&2
  exit 1
fi

if [ -n "$LOCAL_ARCHIVE" ] || [ -n "$LOCAL_CHECKSUM" ]; then
  if [ -z "$LOCAL_ARCHIVE" ] || [ -z "$LOCAL_CHECKSUM" ]; then
    echo "Error: --archive and --checksum must be passed together" >&2
    exit 1
  fi
fi

error() {
  echo "Error: $1" >&2
  exit 1
}

for cmd in curl tar; do
  command -v "$cmd" >/dev/null 2>&1 || error "required command not found: $cmd"
done

sha256_file() {
  if command -v shasum >/dev/null 2>&1; then shasum -a 256 "$1" | awk '{print $1}';
  elif command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | awk '{print $1}';
  elif command -v openssl >/dev/null 2>&1; then openssl dgst -sha256 "$1" | awk '{print $NF}';
  else error "no SHA-256 tool found (need shasum, sha256sum, or openssl)"; fi
}

if [ -n "$STORE_DIR_FLAG" ]; then
  STORE_DIR="$STORE_DIR_FLAG"
elif [ -n "${XQ_SQUAD_STORE_DIR:-}" ]; then
  STORE_DIR="$XQ_SQUAD_STORE_DIR"
elif [ "$SCOPE" = user ]; then
  STORE_DIR="/cursor/stores/user"
else
  STORE_DIR="/cursor/stores/self"
fi

if [ ! -d "$STORE_DIR" ]; then
  echo "Error: store directory does not exist: $STORE_DIR" >&2
  echo "Run bootstrap-project.sh inside a Cursor Project so /cursor/stores/user or /cursor/stores/self is mounted." >&2
  exit 1
fi

ARCHIVE_NAME="squad-${VERSION}.tar.gz"
CHECKSUM_NAME="${ARCHIVE_NAME}.sha256"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

if [ -n "$LOCAL_ARCHIVE" ]; then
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

EXPECTED="$(tr -d ' \n' < "$TMP_DIR/$CHECKSUM_NAME" | awk '{print $1}')"
ACTUAL="$(sha256_file "$TMP_DIR/$ARCHIVE_NAME")"
if [ "$EXPECTED" != "$ACTUAL" ]; then
  error "checksum mismatch: expected $EXPECTED, got $ACTUAL"
fi

if tar -tzf "$TMP_DIR/$ARCHIVE_NAME" | grep -qE '^\.\./|^\./\.\./|^/'; then
  error "archive contains unsafe paths"
fi

if ! tar -tzf "$TMP_DIR/$ARCHIVE_NAME" | grep -qx '.squad/project-workflow.md'; then
  error "archive missing .squad/project-workflow.md"
fi

EXTRACT_DIR="$TMP_DIR/extract"
mkdir -p "$EXTRACT_DIR"
tar -xzf "$TMP_DIR/$ARCHIVE_NAME" -C "$EXTRACT_DIR"
SRC_WORKFLOW="$EXTRACT_DIR/.squad/project-workflow.md"
[ -f "$SRC_WORKFLOW" ] || error "extracted workflow missing"

WORKFLOW_PATH="$STORE_DIR/workflows/xq-squad.md"
UPSTREAM_PATH="${WORKFLOW_PATH}.squad-upstream"
STATE_PATH="$STORE_DIR/workflows/.xq-squad-bootstrap"
PREFS_PATH="$STORE_DIR/preferences.md"
NEW_HASH="$(sha256_file "$SRC_WORKFLOW")"

START_MARK="<!-- XQ_SQUAD_MANAGED_START version:${VERSION} -->"
END_MARK="<!-- XQ_SQUAD_MANAGED_END -->"

prefs_status() {
  if [ ! -f "$PREFS_PATH" ]; then
    echo missing
    return
  fi
  starts="$(grep -c '<!-- XQ_SQUAD_MANAGED_START' "$PREFS_PATH" || true)"
  ends="$(grep -c '<!-- XQ_SQUAD_MANAGED_END -->' "$PREFS_PATH" || true)"
  if [ "$starts" = 0 ] && [ "$ends" = 0 ]; then
    echo append
    return
  fi
  if [ "$starts" = 1 ] && [ "$ends" = 1 ]; then
    start_line="$(grep -n '<!-- XQ_SQUAD_MANAGED_START' "$PREFS_PATH" | head -n 1 | cut -d: -f1)"
    end_line="$(grep -n '<!-- XQ_SQUAD_MANAGED_END -->' "$PREFS_PATH" | head -n 1 | cut -d: -f1)"
    if [ "$start_line" -lt "$end_line" ]; then
      echo replace
      return
    fi
  fi
  echo malformed
}

PREFS_ACTION="$(prefs_status)"
if [ "$PREFS_ACTION" = malformed ]; then
  error "malformed XQ_SQUAD_MANAGED markers in $PREFS_PATH; refusing to overwrite user content"
fi

WORKFLOW_ACTION="install"
if [ -f "$WORKFLOW_PATH" ]; then
  CUR_HASH="$(sha256_file "$WORKFLOW_PATH")"
  RECORDED_HASH=""
  if [ -f "$STATE_PATH" ]; then
    RECORDED_HASH="$(sed -n 's/^sha256=//p' "$STATE_PATH" | head -n 1)"
  fi
  if [ "$CUR_HASH" = "$NEW_HASH" ]; then
    WORKFLOW_ACTION="unchanged"
  elif [ -n "$RECORDED_HASH" ] && [ "$CUR_HASH" = "$RECORDED_HASH" ]; then
    WORKFLOW_ACTION="upgrade"
  elif [ -z "$RECORDED_HASH" ] && [ "$CUR_HASH" = "$NEW_HASH" ]; then
    WORKFLOW_ACTION="unchanged"
  else
    WORKFLOW_ACTION="conflict"
  fi
fi

echo "Store: $STORE_DIR (scope=$SCOPE)"
echo "Workflow: $WORKFLOW_ACTION -> $WORKFLOW_PATH"
echo "Preferences: $PREFS_ACTION -> $PREFS_PATH"

if [ "$WORKFLOW_ACTION" = conflict ]; then
  if [ "$DRY_RUN" = true ]; then
    echo "Error: local edits detected in $WORKFLOW_PATH; dry-run wrote nothing" >&2
    exit 1
  fi
  mkdir -p "$STORE_DIR/workflows"
  cp "$SRC_WORKFLOW" "$UPSTREAM_PATH"
  echo "Error: local edits detected in $WORKFLOW_PATH; upstream version written to $UPSTREAM_PATH" >&2
  exit 1
fi

if [ "$DRY_RUN" = true ]; then
  echo "Dry run successful for $VERSION into $STORE_DIR"
  exit 0
fi

mkdir -p "$STORE_DIR/workflows"

if [ "$WORKFLOW_ACTION" != unchanged ]; then
  cp "$SRC_WORKFLOW" "$WORKFLOW_PATH"
fi

printf 'version=%s\nsha256=%s\n' "$VERSION" "$NEW_HASH" > "$STATE_PATH"

BLOCK_FILE="$TMP_DIR/managed-block.md"
{
  echo "$START_MARK"
  echo "XQ Squad Project coordinator workflow: read workflows/xq-squad.md."
  echo "Project Worker Mode uses <!-- XQ_SQUAD_PROJECT_WORKER skill:<name> branch:<name> -->."
  echo "Keep Draft PRs until explicit human approval. Ready/merge/release need that approval."
  echo "$END_MARK"
} > "$BLOCK_FILE"

NEW_PREFS="$TMP_DIR/preferences.md"
if [ "$PREFS_ACTION" = missing ]; then
  cp "$BLOCK_FILE" "$NEW_PREFS"
elif [ "$PREFS_ACTION" = append ]; then
  if [ -f "$PREFS_PATH" ]; then
    cp "$PREFS_PATH" "$NEW_PREFS"
    if [ -s "$NEW_PREFS" ]; then
      printf '\n' >> "$NEW_PREFS"
    fi
  else
    : > "$NEW_PREFS"
  fi
  cat "$BLOCK_FILE" >> "$NEW_PREFS"
else
  awk -v blockfile="$BLOCK_FILE" '
    BEGIN {
      while ((getline line < blockfile) > 0) block = block line "\n"
      close(blockfile)
    }
    /<!-- XQ_SQUAD_MANAGED_START/ { printf "%s", block; skip=1; next }
    /<!-- XQ_SQUAD_MANAGED_END -->/ { skip=0; next }
    !skip { print }
  ' "$PREFS_PATH" > "$NEW_PREFS"
fi

if [ ! -f "$PREFS_PATH" ] || ! cmp -s "$NEW_PREFS" "$PREFS_PATH"; then
  mv "$NEW_PREFS" "$PREFS_PATH"
fi

echo "XQ Squad Project workflow $VERSION installed into $STORE_DIR (scope=$SCOPE)"
