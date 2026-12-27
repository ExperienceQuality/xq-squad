import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, cp, rm } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'distribution');
const { validateAdapters, parseFrontmatter } = await import(path.join(ROOT, 'scripts/validate-cursor-adapter.mjs'));
const { mergeHooksConfig, mergeCursorHooks } = await import(path.join(DIST, '.squad/scripts/merge-cursor-hooks.mjs'));
const { upgradeManaged } = await import(path.join(DIST, '.squad/scripts/upgrade-managed.mjs'));

const tmp = () => mkdtemp(path.join(tmpdir(), 'xq-cursor-'));
const sha = (s) => createHash('sha256').update(s).digest('hex');

test('distribution v4 adapters validate', () => {
  assert.deepEqual(validateAdapters(DIST), []);
});

test('validator rejects plain .md rules and mismatched skill names', async () => {
  const d = await tmp();
  await cp(DIST, d, { recursive: true });
  await writeFile(path.join(d, '.cursor/rules/extra.md'), '# ignored by Cursor\n');
  const skill = path.join(d, '.cursor/skills/caveman/SKILL.md');
  await writeFile(skill, (await readFile(skill, 'utf8')).replace('name: caveman', 'name: cavemann'));
  const errors = validateAdapters(d).join('\n');
  assert.match(errors, /extra\.md: Cursor rules must use \.mdc/);
  assert.match(errors, /name must match folder caveman/);
  await rm(d, { recursive: true, force: true });
});

test('cursor subagents and rule reference v4 entrypoints', async () => {
  for (const role of ['dev', 'test']) {
    const fm = parseFrontmatter(await readFile(path.join(DIST, `.cursor/agents/${role}.md`), 'utf8'));
    assert.equal(fm.data.name, role);
    assert.match(fm.body, /when to use/i);
    assert.match(fm.body, /Never commit, push, or open a PR/);
    assert.match(fm.body, /MEMORY\.md/);
  }
  const rule = await readFile(path.join(DIST, '.cursor/rules/xq-squad.mdc'), 'utf8');
  assert.ok(rule.includes('xq-run'));
  assert.ok(rule.includes('xq-review'));
  assert.ok(!existsSync(path.join(DIST, '.squad/agents/lead.md')));
  assert.doesNotMatch(rule, /agents\/lead\.md/);
});

test('dual-mode entry contract: marker, fail-fast, standalone default, git exception', async () => {
  const agents = await readFile(path.join(DIST, 'AGENTS.md'), 'utf8');
  const rule = await readFile(path.join(DIST, '.cursor/rules/xq-squad.mdc'), 'utf8');
  const marker = '<!-- XQ_SQUAD_PROJECT_WORKER skill:<name> branch:<name> -->';

  assert.ok(agents.includes(marker), 'AGENTS.md missing worker marker syntax');
  assert.ok(rule.includes(marker), 'rule missing worker marker syntax');
  assert.match(agents, /## Mode selection/);
  assert.match(agents, /### Project Worker Mode/);
  assert.match(agents, /### Standalone Local Mode \(default\)/);
  assert.match(agents, /Do not fall back to Agent Lead/);
  assert.match(rule, /do not fall back to Agent Lead/);
  assert.match(agents, /malformed, duplicated, or incomplete worker marker/);
  assert.match(agents, /stop and report the problem to the coordinator/);
  assert.match(rule, /malformed or incomplete, stop and report/);
  assert.match(agents, /If the worker marker is absent, follow the existing Agent Lead contract/);
  assert.match(agents, /You are the \*\*Agent Lead\*\*/);
  assert.match(rule, /Otherwise, for a finalized Grok Bot spec, load and run \*\*`xq-run`\*\*/);
  assert.match(agents, /XQ_SQUAD_XQ_REVIEW_PACKET/);
  assert.match(agents, /does not activate or invalidate Project Worker Mode/);

  for (const [label, text] of [['AGENTS.md', agents], ['xq-squad.mdc', rule]]) {
    assert.match(text, /dev-change/, `${label} git exception must name dev-change`);
    assert.match(text, /test-verify/, `${label} git exception must name test-verify`);
    assert.match(text, /Draft PR/, `${label} git exception must limit to Draft PR`);
    assert.match(text, /assigned feature branch/, `${label} git exception must limit to assigned feature branch`);
    assert.match(text, /explicit (?:user|human) approval/, `${label} must keep approval gate`);
  }
  assert.match(agents, /Git exception \(only `dev-change` and `test-verify`\)/);
  assert.match(rule, /except\*\* in Project Worker Mode for `dev-change` and `test-verify`/);
  assert.match(agents, /`xq-review` is always read-only/);
  assert.match(rule, /Reviewers are always read-only/);

  const size = Buffer.byteLength(agents);
  assert.ok(size <= 16384, `AGENTS.md exceeds 16 KiB: ${size}`);
  assert.equal((agents.match(/<!-- XQ_SQUAD_MANAGED_START/g) || []).length, 1);
  assert.equal((agents.match(/<!-- XQ_SQUAD_MANAGED_END -->/g) || []).length, 1);
  assert.match(agents, /Agent Lead/);
  assert.match(rule, /alwaysApply: true/);
});

test('P2 skills: identical copies, worker mode, local subagents unchanged', async () => {
  for (const name of ['dev-change', 'test-verify', 'xq-review']) {
    const cursor = await readFile(path.join(DIST, `.cursor/skills/${name}/SKILL.md`), 'utf8');
    const agents = await readFile(path.join(DIST, `.agents/skills/${name}/SKILL.md`), 'utf8');
    assert.equal(cursor, agents, `${name} copies must be identical`);
    assert.doesNotMatch(cursor, /\.cursor\/skills\//);
  }
  for (const name of ['dev-change', 'test-verify']) {
    const skill = await readFile(path.join(DIST, `.cursor/skills/${name}/SKILL.md`), 'utf8');
    assert.match(skill, /## Standalone Local Mode/);
    assert.match(skill, /## Project Worker Mode/);
    assert.match(skill, /XQ_SQUAD_PROJECT_WORKER/);
    assert.match(skill, /assigned feature branch/);
    assert.match(skill, /Draft PR/);
    assert.match(skill, /Branch: <assigned feature branch>/);
    assert.match(skill, /Draft PR: <URL or none>/);
    assert.match(skill, /Do not read or edit `\.squad\/MEMORY\.md` directly/);
    assert.match(skill, /sequentially on the same feature branch/);
    assert.match(skill, /No commit, push, or PR/);
  }
  const testVerify = await readFile(path.join(DIST, '.cursor/skills/test-verify/SKILL.md'), 'utf8');
  assert.match(testVerify, /Prefer test-only edits unless the Lead or coordinator/);
  for (const role of ['dev', 'test']) {
    const body = await readFile(path.join(DIST, `.cursor/agents/${role}.md`), 'utf8');
    assert.match(body, /Never commit, push, or open a PR/);
  }
});

test('validator rejects shipped or referenced lead.md', async () => {
  const d = await tmp();
  await cp(DIST, d, { recursive: true });
  await mkdir(path.join(d, '.squad/agents'), { recursive: true });
  await writeFile(path.join(d, '.squad/agents/lead.md'), '# stale\n');
  let errors = validateAdapters(d).join('\n');
  assert.match(errors, /lead\.md must not ship/);
  await rm(path.join(d, '.squad/agents/lead.md'));
  await writeFile(path.join(d, '.cursor/rules/xq-squad.mdc'), (await readFile(path.join(d, '.cursor/rules/xq-squad.mdc'), 'utf8')) + '\nSee .squad/agents/lead.md\n');
  errors = validateAdapters(d).join('\n');
  assert.match(errors, /must not reference .squad\/agents\/lead\.md/);
  await rm(d, { recursive: true, force: true });
});

test('validator rejects retired Devin keys/paths', async () => {
  const d = await tmp();
  await cp(DIST, d, { recursive: true });
  const p = path.join(d, '.squad/squad.json');
  const squad = JSON.parse(readFileSync(p, 'utf8'));
  squad.components.rules['xq-squad'].devin_profile = '../.devin/agents/analyst.md';
  squad.ownership.upstream_managed.push('.devin/agents/**');
  await writeFile(p, JSON.stringify(squad));
  await mkdir(path.join(d, '.devin/agents'), { recursive: true });
  await writeFile(path.join(d, '.devin/agents/analyst.md'), 'x\n');
  const errors = validateAdapters(d).join('\n');
  assert.match(errors, /Devin keys are not supported|\.devin\//);
  await rm(d, { recursive: true, force: true });
});

test('merge-cursor-hooks keeps consumer hooks and replaces squad entries', async () => {
  const dist = { version: 1, hooks: { stop: [{ command: 'node .cursor/hooks/xq-squad-verify-reminder.mjs' }] } };
  const consumer = {
    version: 1,
    extra: true,
    hooks: {
      stop: [{ command: './mine.sh' }, { command: 'node .cursor/hooks/xq-squad-old.mjs' }],
      afterFileEdit: [{ command: './fmt.sh' }],
    },
  };
  const merged = mergeHooksConfig(consumer, dist);
  assert.deepEqual(merged.hooks.stop, [{ command: './mine.sh' }, dist.hooks.stop[0]]);
  assert.deepEqual(merged.hooks.afterFileEdit, [{ command: './fmt.sh' }]);

  const d = await tmp();
  await writeFile(path.join(d, 'dist.json'), JSON.stringify(dist));
  await writeFile(path.join(d, 'hooks.json'), '{ not json');
  const res = await mergeCursorHooks(path.join(d, 'hooks.json'), path.join(d, 'dist.json'), path.join(d, 'hooks.json'));
  assert.equal(res.status, 'conflict');
});

async function fixture(files, state) {
  const target = await tmp();
  const next = await tmp();
  for (const [rel, [installed, upstream]] of Object.entries(files)) {
    if (installed !== null) {
      await mkdir(path.dirname(path.join(target, rel)), { recursive: true });
      await writeFile(path.join(target, rel), installed);
    }
    if (upstream !== null) {
      await mkdir(path.dirname(path.join(next, rel)), { recursive: true });
      await writeFile(path.join(next, rel), upstream);
    }
  }
  for (const d of [target, next]) {
    await mkdir(path.join(d, '.squad'), { recursive: true });
    await writeFile(path.join(d, 'AGENTS.md'), '<!-- XQ_SQUAD_MANAGED_START version:v4.0.0 -->\nx\n<!-- XQ_SQUAD_MANAGED_END -->\n');
  }
  await writeFile(path.join(target, '.squad/install-state.json'), JSON.stringify({ version: '3.1.0', managed_files: state, ownership: JSON.parse(readFileSync(path.join(DIST, '.squad/squad.json'), 'utf8')).ownership }));
  return { target, next };
}

test('upgrade strips squad hooks when v4 ships no hooks.json', async () => {
  const hooks = '{"version":1,"hooks":{"stop":[{"command":"node .cursor/hooks/xq-squad-verify-reminder.mjs"}]}}\n';
  const { target, next } = await fixture({ '.cursor/hooks.json': [hooks, null] }, { '.cursor/hooks.json': sha(hooks) });
  await writeFile(path.join(next, '.squad/squad.json'), readFileSync(path.join(DIST, '.squad/squad.json')));
  await writeFile(path.join(next, '.squad/retired.json'), readFileSync(path.join(DIST, '.squad/retired.json')));
  const res = await upgradeManaged(target, next, 'v4.0.0', { retired: 'remove' });
  assert.equal(res.conflicts.length, 0);
  assert.ok(!existsSync(path.join(target, '.cursor/hooks.json')));
});