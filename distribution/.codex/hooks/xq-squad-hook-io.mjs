// Shared stdin/stdout helpers for XQ Squad Codex hooks.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function readStdinJson() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  try {
    return raw.trim() ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function respond(output) {
  process.stdout.write(JSON.stringify(output) + '\n');
}

export function projectDir(input) {
  const roots = Array.isArray(input?.workspace_roots) ? input.workspace_roots : [];
  return process.env.CODEX_PROJECT_DIR || roots[0] || input?.cwd || process.cwd();
}

// Root of the checkout that ships this hook (<root>/.codex/hooks/<file>).
export const HOOK_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
