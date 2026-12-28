// Validates Cursor adapter (and optionally Codex) in a distribution directory.
// Usage: node scripts/validate-cursor-adapter.mjs <distribution-dir>
// Set SQ_VALIDATE_CODEX=1 to validate deferred Codex adapter files (not required for v4 CI).
import { readFileSync, existsSync, readdirSync, statSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const RUNTIMES = new Set(['cursor', 'codex']);
const COMPONENT_PATH_KEYS = ['path', 'cursor_profile', 'cursor_path', 'codex_profile'];
export const CURSOR_SUBAGENT_ROLES = ['dev', 'test'];
export const SQUAD_CANONICAL_AGENT_ROLES = [];
export const CODEX_AGENT_ROLES = ['analyst', 'implementer', 'tester', 'memory-maintainer'];
export const CANONICAL_AGENT_ROLES = SQUAD_CANONICAL_AGENT_ROLES;
/** @deprecated Use CURSOR_SUBAGENT_ROLES or CANONICAL_AGENT_ROLES */
export const ROLES = CURSOR_SUBAGENT_ROLES;
const REQUIRED_SKILLS = ['xq-run', 'xq-review', 'dev-change', 'test-verify', 'caveman'];
const V4_SCRIPTS = [
  'worktree.mjs',
  'cleanup.mjs',
  'xq-review-packet.mjs',
  'upgrade-managed.mjs',
  'merge-agents.mjs',
  'write-install-state.mjs',
  'runtime-select.mjs',
  'delivery-worktree.mjs',
  'merge-cursor-hooks.mjs',
  'merge-codex-hooks.mjs',
];

export function parseFrontmatter(text) {
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
  if (!m) return null;
  const data = {};
  for (const line of m[1].split('\n')) {
    const kv = /^([A-Za-z_-]+):\s*(.*)$/.exec(line);
    if (kv) data[kv[1]] = kv[2].trim();
  }
  return { data, body: m[2] };
}

export function validateAdapters(dist) {
  const errors = [];
  const err = (m) => errors.push(m);
  const read = (rel) => readFileSync(path.join(dist, rel), 'utf8');
  const has = (rel) => existsSync(path.join(dist, rel));
  const ls = (rel) => (has(rel) ? readdirSync(path.join(dist, rel)) : []);

  for (const f of ls('.cursor/rules')) {
    if (!f.endsWith('.mdc')) { err(`.cursor/rules/${f}: Cursor rules must use .mdc`); continue; }
    const fm = parseFrontmatter(read(`.cursor/rules/${f}`));
    if (!fm) { err(`.cursor/rules/${f}: missing frontmatter`); continue; }
    if (!fm.data.description) err(`.cursor/rules/${f}: missing description`);
    if (!('alwaysApply' in fm.data) && !('globs' in fm.data)) err(`.cursor/rules/${f}: needs alwaysApply or globs`);
    if ('alwaysApply' in fm.data && !['true', 'false'].includes(fm.data.alwaysApply)) err(`.cursor/rules/${f}: alwaysApply must be boolean`);
  }
  if (!has('.cursor/rules/xq-squad.mdc')) err('.cursor/rules/xq-squad.mdc missing');
  const rule = read('.cursor/rules/xq-squad.mdc');
  if (!rule.includes('xq-run')) err('.cursor/rules/xq-squad.mdc must reference xq-run');
  if (!rule.includes('xq-review')) err('.cursor/rules/xq-squad.mdc must reference xq-review');
  if (!rule.includes('XQ_SQUAD_PROJECT_WORKER')) err('.cursor/rules/xq-squad.mdc must document XQ_SQUAD_PROJECT_WORKER');
  if (!/do not fall back to Agent Lead/i.test(rule)) err('.cursor/rules/xq-squad.mdc must fail closed on malformed worker briefs');
  if (!rule.includes('Draft PR')) err('.cursor/rules/xq-squad.mdc must limit Project Worker git writes to Draft PRs');
  if (has('AGENTS.md')) {
    const agents = read('AGENTS.md');
    if (!agents.includes('XQ_SQUAD_PROJECT_WORKER')) err('AGENTS.md must document XQ_SQUAD_PROJECT_WORKER');
    if (!/Do not fall back to Agent Lead/.test(agents)) err('AGENTS.md must fail closed on malformed worker briefs');
    if (!agents.includes('Standalone Local Mode')) err('AGENTS.md must keep Standalone Local Mode as the default');
    if (!agents.includes('Draft PR')) err('AGENTS.md must limit Project Worker git writes to Draft PRs');
  }
  if (!has('.squad/project-workflow.md')) err('.squad/project-workflow.md missing');

  if (has('.squad/agents/lead.md')) err('.squad/agents/lead.md must not ship (retired in v4.0.1; Lead contract is in AGENTS.md)');
  const shipTree = (dir, base = '') => {
    for (const name of ls(dir)) {
      const rel = base ? `${base}/${name}` : name;
      const full = path.join(dist, dir, name);
      if (statSync(full).isDirectory()) shipTree(path.join(dir, name), rel);
      else if (
        !name.endsWith('merge-agents.mjs') && !name.endsWith('retired.json')
        && /\.(md|mdc|json|mjs)$/.test(name)
        && read(`${dir}/${name}`).includes('.squad/agents/lead.md')
      ) {
        err(`${dir}/${name}: must not reference .squad/agents/lead.md`);
      }
    }
  };
  if (has('.squad/agents')) shipTree('.squad/agents', '.squad/agents');
  for (const root of ['.cursor', '.agents', 'AGENTS.md']) {
    if (has(root) && statSync(path.join(dist, root)).isFile()) {
      if (read(root).includes('.squad/agents/lead.md')) err(`${root}: must not reference .squad/agents/lead.md`);
    } else if (has(root)) shipTree(root, root);
  }
  for (const role of CURSOR_SUBAGENT_ROLES) {
    const rel = `.cursor/agents/${role}.md`;
    if (!has(rel)) { err(`${rel} missing (cursor adapter)`); continue; }
    const fm = parseFrontmatter(read(rel));
    if (!fm) { err(`${rel}: missing frontmatter`); continue; }
    if (fm.data.name !== role) err(`${rel}: name must be ${role}`);
    if (!fm.data.description) err(`${rel}: missing description`);
    if (!/Never commit, push, or open a PR/i.test(fm.body)) err(`${rel}: must forbid commit/push/PR`);
    if (!/MEMORY\.md/i.test(fm.body)) err(`${rel}: must mention MEMORY.md constraints`);
    if (!/when to use/i.test(fm.body)) err(`${rel}: must include playbook pointer index`);
    if ('readonly' in fm.data && !['true', 'false'].includes(fm.data.readonly)) err(`${rel}: readonly must be boolean`);
  }
  for (const legacy of ['analyst', 'implementer', 'tester', 'memory-maintainer', 'reviewer']) {
    if (has(`.cursor/agents/${legacy}.md`)) err(`.cursor/agents/${legacy}.md: v4 ships only dev and test subagents`);
  }

  const validateSkillTree = (root) => {
    for (const name of REQUIRED_SKILLS) {
      const rel = `${root}/${name}/SKILL.md`;
      if (!has(rel)) { err(`${rel} missing`); continue; }
      const fm = parseFrontmatter(read(rel));
      if (!fm) { err(`${rel}: missing frontmatter`); continue; }
      if (fm.data.name !== name) err(`${rel}: name must match folder ${name}`);
      if (!fm.data.description) err(`${rel}: missing description`);
      if (/\.cursor\/skills\//.test(fm.body)) err(`${rel}: must not hardcode .cursor/skills/ paths`);
      if (name === 'dev-change' || name === 'test-verify') {
        if (!fm.body.includes('## Project Worker Mode')) err(`${rel}: missing Project Worker Mode`);
        if (!fm.body.includes('XQ_SQUAD_PROJECT_WORKER')) err(`${rel}: missing XQ_SQUAD_PROJECT_WORKER`);
        if (!fm.body.includes('Draft PR')) err(`${rel}: Project Worker Mode must use Draft PRs`);
      }
      if (name === 'xq-review') {
        if (!/fresh Cloud Agent worker/i.test(fm.body)) err(`${rel}: missing Cloud Agent review entry`);
        if (!fm.body.includes('Read-only reviewer precedence')) err(`${rel}: missing read-only reviewer precedence`);
      }
    }
    for (const dir of ls(root)) {
      const rel = `${root}/${dir}/SKILL.md`;
      if (!statSync(path.join(dist, root, dir)).isDirectory() || !has(rel)) { err(`${rel} missing`); continue; }
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(dir)) err(`${rel}: name must be lowercase-hyphenated`);
      const fm = parseFrontmatter(read(rel));
      if (!fm) continue;
      if (fm.data.name !== dir) err(`${rel}: name must match folder ${dir}`);
    }
  };
  validateSkillTree('.cursor/skills');
  validateSkillTree('.agents/skills');

  for (const name of V4_SCRIPTS) {
    if (!has(`.squad/scripts/${name}`)) err(`.squad/scripts/${name} missing`);
  }
  if (has('.cursor/hooks.json')) err('.cursor/hooks.json must not ship in v4');
  if (has('.cursor/hooks')) err('.cursor/hooks/ must not ship in v4');

  const validateCodex = process.env.SQ_VALIDATE_CODEX === '1';
  if (validateCodex) {
    for (const role of CODEX_AGENT_ROLES) {
      const rel = `.codex/agents/${role}.toml`;
      if (!has(rel)) { err(`${rel} missing (codex adapter)`); continue; }
      const text = read(rel);
      if (!new RegExp(`^name\\s*=\\s*"${role}"`, 'm').test(text)) err(`${rel}: name must be "${role}"`);
    }
    if (!has('.codex/rules/git-guard.rules')) err('.codex/rules/git-guard.rules missing');
  }

  if (has('.devin')) err('.devin/ must not be shipped: the Devin adapter was retired (D1)');

  const squad = JSON.parse(read('.squad/squad.json'));
  if (squad.version !== '4.1.0') err(`squad.json version must be 4.1.0 for this validator pass (got ${squad.version})`);
  if (squad.release_tag !== 'v4.1.0') err(`squad.json release_tag must be v4.1.0 for this validator pass (got ${squad.release_tag})`);
  if (squad.components?.workflows?.['project-workflow']?.path !== 'project-workflow.md') {
    err('squad.json must register components.workflows.project-workflow');
  }
  if (!(squad.ownership?.upstream_managed || []).includes('.squad/project-workflow.md')) {
    err('squad.json ownership.upstream_managed must include .squad/project-workflow.md');
  }

  for (const [kind, group] of Object.entries(squad.components || {})) {
    for (const [name, c] of Object.entries(group)) {
      for (const key of Object.keys(c)) {
        if (/^devin/.test(key)) err(`squad.json ${kind}.${name}.${key}: Devin keys are not supported`);
      }
      for (const key of COMPONENT_PATH_KEYS) {
        if (!c[key]) continue;
        if (/(^|\/)\.devin\//.test(c[key])) err(`squad.json ${kind}.${name}.${key}: ${c[key]} points into .devin/`);
        else if (!existsSync(path.join(dist, '.squad', c[key]))) err(`squad.json ${kind}.${name}.${key}: ${c[key]} missing`);
      }
    }
  }
  for (const [rt, r] of Object.entries(squad.runtimes || {})) {
    if (!RUNTIMES.has(rt)) { err(`squad.json runtimes.${rt}: unsupported runtime (supported: cursor, codex)`); continue; }
    if (!existsSync(path.join(dist, '.squad', r.adapter_root))) err(`squad.json runtimes.${rt}: ${r.adapter_root} missing`);
  }
  for (const group of ['upstream_managed', 'merge_managed', 'consumer_owned']) {
    for (const glob of squad.ownership?.[group] || []) {
      if (glob.startsWith('.devin/')) err(`squad.json ownership.${group}: ${glob} (Devin retired)`);
    }
  }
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
  const errors = validateAdapters(path.resolve(process.argv[2] || 'distribution'));
  for (const e of errors) console.error(`Error: ${e}`);
  process.exit(errors.length ? 1 : 0);
}