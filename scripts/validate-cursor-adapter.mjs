// Validates Cursor and Codex adapters in a distribution directory against the
// documented runtime formats and the canonical .squad contracts.
// Usage: node scripts/validate-cursor-adapter.mjs <distribution-dir>
import { readFileSync, existsSync, readdirSync, statSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const RUNTIMES = new Set(['cursor', 'codex']);
const COMPONENT_PATH_KEYS = ['path', 'cursor_profile', 'cursor_path', 'codex_profile'];
export const CURSOR_SUBAGENT_ROLES = ['dev', 'test'];
export const SQUAD_CANONICAL_AGENT_ROLES = ['analyst', 'implementer', 'tester', 'memory-maintainer', 'reviewer'];
export const CODEX_AGENT_ROLES = ['analyst', 'implementer', 'tester', 'memory-maintainer'];
export const CANONICAL_AGENT_ROLES = SQUAD_CANONICAL_AGENT_ROLES;
/** @deprecated Use CURSOR_SUBAGENT_ROLES or CANONICAL_AGENT_ROLES */
export const ROLES = CURSOR_SUBAGENT_ROLES;
const REQUIRED_SKILLS = ['squad-delivery', 'goldfish-review', 'train-me', 'caveman', 'fetch-openapi-spec'];
// Hook events from https://cursor.com/docs/agent/hooks
export const HOOK_EVENTS = new Set([
  'sessionStart', 'sessionEnd', 'preToolUse', 'postToolUse', 'postToolUseFailure',
  'subagentStart', 'subagentStop', 'beforeShellExecution', 'afterShellExecution',
  'beforeMCPExecution', 'afterMCPExecution', 'beforeReadFile', 'afterFileEdit',
  'beforeSubmitPrompt', 'preCompact', 'stop', 'afterAgentResponse', 'afterAgentThought',
  'beforeTabFileRead', 'afterTabFileEdit',
]);
const HOOK_ENTRY_KEYS = new Set(['command', 'type', 'prompt', 'matcher', 'timeout', 'failClosed', 'loop_limit', 'model']);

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

  for (const role of SQUAD_CANONICAL_AGENT_ROLES) {
    const canonical = `.squad/agents/${role}.md`;
    if (!has(canonical)) err(`${canonical} missing`);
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
  for (const legacy of ['analyst', 'implementer', 'tester', 'memory-maintainer']) {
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

  for (const role of CODEX_AGENT_ROLES) {
    const canonical = `.squad/agents/${role}.md`;
    const rel = `.codex/agents/${role}.toml`;
    if (!has(rel)) { err(`${rel} missing (codex adapter)`); continue; }
    const text = read(rel);
    if (!new RegExp(`^name\\s*=\\s*"${role}"`, 'm').test(text)) err(`${rel}: name must be "${role}"`);
    if (!/^description\s*=\s*"/m.test(text)) err(`${rel}: missing description`);
    if (!/^developer_instructions\s*=\s*"""/m.test(text)) err(`${rel}: missing developer_instructions`);
    if (!text.includes(canonical)) err(`${rel}: must reference ${canonical}`);
  }

  if (!has('.codex/rules/git-guard.rules')) err('.codex/rules/git-guard.rules missing');
  else {
    const rules = read('.codex/rules/git-guard.rules');
    for (const needle of ['git", "commit"', 'git", "push"', 'gh", "pr", "create"', 'gh", "release", "create"']) {
      if (!rules.includes(`pattern = ["${needle}`)) err(`.codex/rules/git-guard.rules: missing prefix_rule for ${needle}`);
    }
    if (!/decision\s*=\s*"prompt"/.test(rules)) err('.codex/rules/git-guard.rules: expected decision = "prompt"');
  }

  if (!has('.codex/hooks.json')) err('.codex/hooks.json missing');
  else {
    let cfg;
    try { cfg = JSON.parse(read('.codex/hooks.json')); } catch (e) { err(`.codex/hooks.json: ${e.message}`); }
    if (cfg) {
      if (!cfg.hooks?.PreToolUse) err('.codex/hooks.json: PreToolUse missing');
      if (!cfg.hooks?.Stop) err('.codex/hooks.json: Stop missing');
      const cmds = [];
      for (const group of Object.values(cfg.hooks || {})) {
        for (const entry of group || []) {
          for (const h of entry.hooks || []) {
            if (h.command) cmds.push(h.command);
          }
        }
      }
      for (const need of [
        'node .codex/hooks/xq-squad-scope-guard.mjs',
        'node .codex/hooks/xq-squad-verify-reminder.mjs',
      ]) {
        if (!cmds.includes(need)) err(`.codex/hooks.json: missing command ${need}`);
        else if (!has(need.replace(/^node /, ''))) err(`.codex/hooks.json: ${need.replace(/^node /, '')} missing`);
      }
    }
  }

  if (!has('.squad/scripts/scope-guard-core.mjs')) err('.squad/scripts/scope-guard-core.mjs missing');

  if (has('.devin')) err('.devin/ must not be shipped: the Devin adapter was retired (D1)');

  if (!has('.cursor/hooks.json')) err('.cursor/hooks.json missing');
  else {
    let cfg;
    try { cfg = JSON.parse(read('.cursor/hooks.json')); } catch (e) { err(`.cursor/hooks.json: ${e.message}`); }
    if (cfg) {
      if (cfg.version !== 1) err('.cursor/hooks.json: version must be 1');
      for (const [event, entries] of Object.entries(cfg.hooks || {})) {
        if (!HOOK_EVENTS.has(event)) err(`.cursor/hooks.json: unsupported event ${event}`);
        if (!Array.isArray(entries)) { err(`.cursor/hooks.json: ${event} must be an array`); continue; }
        for (const e of entries) {
          for (const k of Object.keys(e)) if (!HOOK_ENTRY_KEYS.has(k)) err(`.cursor/hooks.json: ${event} has unknown key ${k}`);
          const script = /^node (\.cursor\/hooks\/xq-squad-[a-z-]+\.mjs)$/.exec(e.command || '');
          if (!script) err(`.cursor/hooks.json: ${event} command must be "node .cursor/hooks/xq-squad-*.mjs"`);
          else if (!has(script[1])) err(`.cursor/hooks.json: ${script[1]} missing`);
          if (e.matcher !== undefined) { try { new RegExp(e.matcher); } catch { err(`.cursor/hooks.json: bad matcher in ${event}`); } }
        }
      }
    }
  }

  const squad = JSON.parse(read('.squad/squad.json'));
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
