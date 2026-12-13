// XQ Squad Codex hook (PreToolUse for apply_patch / Edit / Write).
// Parses patch targets and reuses the shared .squad scope-guard core.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { readStdinJson, respond, projectDir, HOOK_ROOT } from './xq-squad-hook-io.mjs';
import { decideWritePath, deny, deliveryIdOf, pathsFromApplyPatch } from '../../.squad/scripts/scope-guard-core.mjs';

function targetPaths(input) {
  const ti = input?.tool_input && typeof input.tool_input === 'object' ? input.tool_input : {};
  const direct = ti.file_path ?? ti.path ?? ti.target_file ?? input?.file_path;
  if (typeof direct === 'string' && direct.length > 0) return [direct];
  if (typeof ti.command === 'string') return pathsFromApplyPatch(ti.command);
  return [];
}

export async function decide(input, { helpersRoot = HOOK_ROOT } = {}) {
  const paths = targetPaths(input);
  if (paths.length === 0) return { permission: 'allow' };
  const project = projectDir(input);
  for (const rawPath of paths) {
    const out = await decideWritePath({ rawPath, projectDir: project, helpersRoot });
    if (out.permission === 'deny') return out;
  }
  return { permission: 'allow' };
}

function toCodexDeny(out) {
  if (out.permission !== 'deny') return {};
  return {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: out.agent_message || out.user_message || 'XQ Squad scope guard denied this write.',
    },
  };
}

if (process.argv[1] && pathToFileURL(fs.realpathSync(process.argv[1])).href === import.meta.url) {
  const input = await readStdinJson();
  let out;
  try {
    out = toCodexDeny(await decide(input));
  } catch (err) {
    out = deliveryIdOf(projectDir(input))
      ? toCodexDeny(deny(`hook error: ${err.message}`))
      : {};
  }
  respond(out);
}
