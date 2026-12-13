// XQ Squad Codex Stop hook. In a delivery worktree with uncommitted changes,
// continue once with a verification reminder. Uses stop_hook_active as the
// loop guard (Codex equivalent of Cursor loop_limit: 1).
import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { readStdinJson, respond, projectDir } from './xq-squad-hook-io.mjs';
import { deliveryIdOf } from '../../.squad/scripts/scope-guard-core.mjs';

export function decide(input, { gitStatus } = {}) {
  if (input?.stop_hook_active) return {};
  const dir = projectDir(input);
  const id = deliveryIdOf(dir);
  if (!id) return {};
  let dirty = '';
  try {
    dirty = gitStatus ? gitStatus(dir) : execFileSync('git', ['-C', dir, 'status', '--porcelain'], { encoding: 'utf8' });
  } catch {
    return {};
  }
  if (!dirty.trim()) return {};
  return {
    decision: 'block',
    reason:
      `XQ Squad delivery ${id} has uncommitted changes. Before finishing, confirm the VERIFICATION stage ` +
      '(checks run and their observed results, plus delivery-verify write verification) and report memory status ' +
      '(UPDATED, UNCHANGED, or BLOCKED), per .squad/workflows/delivery.md. If already reported, reply "done".',
  };
}

if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) {
  let out = {};
  try {
    out = decide(await readStdinJson());
  } catch {}
  respond(out);
}
