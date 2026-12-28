#!/usr/bin/env bash
# Negative validation: missing workflow/contracts and bootstrap in distribution fail.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP_BASE="$(mktemp -d)"
trap 'rm -rf "$TMP_BASE"' EXIT
fail() { echo "FAIL: $1" >&2; exit 1; }

copy_repo() {
  local dest="$1"
  mkdir -p "$dest"
  tar -C "$REPO_ROOT" -cf - --exclude .git --exclude node_modules --exclude .releases . | tar -C "$dest" -xf -
}

expect_validate_fail() {
  local dir="$1" needle="$2" label="$3"
  set +e
  out="$(bash "$dir/scripts/validate.sh" 2>&1)"
  st=$?
  set -e
  [ "$st" -ne 0 ] || fail "$label: validate.sh succeeded"
  printf '%s\n' "$out" | grep -q "$needle" || fail "$label: missing error '$needle' in: $out"
}

D="$TMP_BASE/no-workflow"
copy_repo "$D"
rm -f "$D/distribution/.squad/project-workflow.md"
expect_validate_fail "$D" "project-workflow.md missing" "missing workflow"

D="$TMP_BASE/no-contract"
copy_repo "$D"
# Strip the worker marker from AGENTS.md.
python3 - <<PY
from pathlib import Path
p = Path("$D/distribution/AGENTS.md")
p.write_text(p.read_text().replace("XQ_SQUAD_PROJECT_WORKER", "XQ_SQUAD_WORKER"))
PY
expect_validate_fail "$D" "XQ_SQUAD_PROJECT_WORKER" "missing worker contract"

D="$TMP_BASE/bootstrap-in-dist"
copy_repo "$D"
cp "$D/bootstrap-project.sh" "$D/distribution/bootstrap-project.sh"
expect_validate_fail "$D" "source-only file in distribution: bootstrap-project.sh" "bootstrap in distribution"

echo "validate-negative tests passed"
