// Validates the Codex adapter in a distribution directory (agents, rules,
// hooks, shared .agents/skills) and portable AGENTS.md size for Codex's
// 32 KiB project-doc budget.
// Usage: node scripts/validate-codex-adapter.mjs <distribution-dir>
import { readFileSync, existsSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateAdapters } from './validate-cursor-adapter.mjs';

const CODEX_AGENTS_BUDGET = 32 * 1024;

export function validateCodexAdapter(dist) {
  const errors = validateAdapters(dist);
  const err = (m) => errors.push(m);
  if (!existsSync(path.join(dist, '.codex'))) err('.codex/ missing');
  if (!existsSync(path.join(dist, '.agents/skills'))) err('.agents/skills/ missing');
  const agentsPath = path.join(dist, 'AGENTS.md');
  if (existsSync(agentsPath)) {
    const size = statSync(agentsPath).size;
    if (size > CODEX_AGENTS_BUDGET) err(`AGENTS.md exceeds Codex 32 KiB budget: ${size} bytes`);
  } else {
    err('AGENTS.md missing');
  }
  const squad = JSON.parse(readFileSync(path.join(dist, '.squad/squad.json'), 'utf8'));
  if (!squad.runtimes?.codex) err('squad.json missing runtimes.codex');
  return errors;
}

function isMain() {
  try {
    return Boolean(process.argv[1]) && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url;
  } catch {
    return false;
  }
}

if (isMain()) {
  const errors = validateCodexAdapter(path.resolve(process.argv[2] || 'distribution'));
  for (const e of errors) console.error(`Error: ${e}`);
  process.exit(errors.length ? 1 : 0);
}
