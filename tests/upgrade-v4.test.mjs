import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, unlink } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'distribution');
const { upgradeManaged } = await import(path.join(DIST, '.squad/scripts/upgrade-managed.mjs'));
const { stripCursorSquadHooks } = await import(path.join(DIST, '.squad/scripts/merge-cursor-hooks.mjs'));

const sha = (s) => createHash('sha256').update(s).digest('hex');
const tmp = () => mkdtemp(path.join(tmpdir(), 'xq-v4-up-'));

async function put(root, rel, text) {
  await mkdir(path.dirname(path.join(root, rel)), { recursive: true });
  await writeFile(path.join(root, rel), text);
}

const V4_MANIFEST = JSON.parse(await readFile(path.join(DIST, '.squad/retired.json'), 'utf8'));

test('retired.json catalogs key v4 removals from v2.1/v3', () => {
  const paths = new Set(V4_MANIFEST.retired.map((e) => e.path).filter(Boolean));
  for (const p of [
    '.cursor/hooks/xq-squad-git-guard.mjs',
    '.cursor/skills/squad-delivery/SKILL.md',
    '.squad/README.md',
    '.squad/workflows/goldfish-review.md',
    '.squad/schemas/delivery-session.schema.json',
    '.squad/scripts/delivery-session.mjs',
    '.squad/agents/lead.md',
  ]) {
    assert.ok(paths.has(p), `missing retired path ${p}`);
  }
  const lead = V4_MANIFEST.retired.find((e) => e.path === '.squad/agents/lead.md');
  assert.equal(lead?.since, '4.0.1');
});
const V4_SQUAD = JSON.parse(await readFile(path.join(DIST, '.squad/squad.json'), 'utf8'));
V4_SQUAD.memory_schema_version = '2.0.0';

test('stripCursorSquadHooks removes squad entries, keeps custom hooks, deletes empty file', async () => {
  const d = await tmp();
  const hooks = {
    version: 1,
    hooks: {
      stop: [
        { command: 'node .cursor/hooks/xq-squad-verify-reminder.mjs', timeout: 15 },
        { command: './mine.sh', timeout: 5 },
      ],
    },
  };
  await writeFile(path.join(d, 'hooks.json'), `${JSON.stringify(hooks)}\n`);
  const res = await stripCursorSquadHooks(path.join(d, 'hooks.json'));
  assert.equal(res.deleted, false);
  const kept = JSON.parse(await readFile(path.join(d, 'hooks.json'), 'utf8'));
  assert.equal(kept.hooks.stop.length, 1);
  assert.match(kept.hooks.stop[0].command, /mine\.sh/);

  const onlySquad = {
    version: 1,
    hooks: { stop: [{ command: 'node .cursor/hooks/xq-squad-git-guard.mjs' }] },
  };
  await writeFile(path.join(d, 'hooks2.json'), `${JSON.stringify(onlySquad)}\n`);
  const del = await stripCursorSquadHooks(path.join(d, 'hooks2.json'));
  assert.equal(del.deleted, true);
  assert.equal(existsSync(path.join(d, 'hooks2.json')), false);
});

test('v4 upgrade strips hooks when release ships no hooks.json', async () => {
  const target = await tmp();
  const next = await tmp();
  const hooks = {
    version: 1,
    hooks: { stop: [{ command: 'node .cursor/hooks/xq-squad-verify-reminder.mjs' }] },
  };
  await put(target, '.cursor/hooks.json', `${JSON.stringify(hooks)}\n`);
  await put(target, '.cursor/hooks/xq-squad-verify-reminder.mjs', '// hook\n');
  await put(target, 'AGENTS.md', '<!-- XQ_SQUAD_MANAGED_START version:v3.1.0 -->\nx\n<!-- XQ_SQUAD_MANAGED_END -->\n');
  await put(next, 'AGENTS.md', '<!-- XQ_SQUAD_MANAGED_START version:v4.0.0 -->\nv4\n<!-- XQ_SQUAD_MANAGED_END -->\n');
  await put(next, '.cursor/agents/dev.md', 'dev\n');
  await put(next, '.squad/retired.json', JSON.stringify(V4_MANIFEST));
  await put(next, '.squad/squad.json', JSON.stringify(V4_SQUAD));

  const managed = {
    '.cursor/hooks.json': sha(`${JSON.stringify(hooks)}\n`),
    '.cursor/hooks/xq-squad-verify-reminder.mjs': sha('// hook\n'),
  };
  await put(target, '.squad/install-state.json', JSON.stringify({
    version: '3.1.0',
    memory_schema_version: '1.0.0',
    managed_files: managed,
    ownership: V4_SQUAD.ownership,
  }));

  const res = await upgradeManaged(target, next, 'v4.0.0', { retired: 'remove' });
  assert.deepEqual(res.conflicts, []);
  assert.equal(existsSync(path.join(target, '.cursor/hooks.json')), false);
  const state = JSON.parse(await readFile(path.join(target, '.squad/install-state.json'), 'utf8'));
  assert.equal(state.managed_files['.cursor/hooks.json'], undefined);
  assert.equal(state.memory_schema_version, '2.0.0');
});

test('v4 upgrade preserves MEMORY.md, .squad/memory/, and .agents/skills/', async () => {
  const target = await tmp();
  const next = await tmp();
  const starter = await readFile(path.join(DIST, '.squad/MEMORY.md'), 'utf8');
  await put(target, '.squad/MEMORY.md', starter);
  await put(target, '.squad/memory/extra.md', 'notes\n');
  await put(target, '.agents/skills/local-foo/SKILL.md', 'mine\n');
  await put(target, '.cursor/agents/tester.md', 'old tester\n');
  await put(target, 'AGENTS.md', '<!-- XQ_SQUAD_MANAGED_START version:v3.0.0 -->\nx\n<!-- XQ_SQUAD_MANAGED_END -->\n');
  await put(next, 'AGENTS.md', '<!-- XQ_SQUAD_MANAGED_START version:v4.0.0 -->\nv4\n<!-- XQ_SQUAD_MANAGED_END -->\n');
  await put(next, '.cursor/agents/dev.md', 'dev\n');
  await put(next, '.squad/retired.json', JSON.stringify(V4_MANIFEST));
  await put(next, '.squad/squad.json', JSON.stringify(V4_SQUAD));

  const managed = {
    '.squad/MEMORY.md': sha(starter),
    '.squad/memory/extra.md': sha('notes\n'),
    '.agents/skills/local-foo/SKILL.md': sha('mine\n'),
    '.cursor/agents/tester.md': sha('old tester\n'),
  };
  await put(target, '.squad/install-state.json', JSON.stringify({
    version: '3.0.0',
    managed_files: managed,
    ownership: V4_SQUAD.ownership,
  }));

  await upgradeManaged(target, next, 'v4.0.0', { retired: 'remove' });
  assert.equal(await readFile(path.join(target, '.squad/MEMORY.md'), 'utf8'), starter);
  assert.equal(await readFile(path.join(target, '.squad/memory/extra.md'), 'utf8'), 'notes\n');
  assert.equal(await readFile(path.join(target, '.agents/skills/local-foo/SKILL.md'), 'utf8'), 'mine\n');
  assert.equal(existsSync(path.join(target, '.cursor/agents/tester.md')), false);
});

test('v4.0.1 upgrade removes stale lead.md with --remove-retired', async () => {
  const target = await tmp();
  const next = await tmp();
  const lead = '# stale v3 lead\n';
  await put(target, '.squad/agents/lead.md', lead);
  await put(target, 'AGENTS.md', '<!-- XQ_SQUAD_MANAGED_START version:v4.0.0 -->\nx\n<!-- XQ_SQUAD_MANAGED_END -->\n');
  await put(next, 'AGENTS.md', '<!-- XQ_SQUAD_MANAGED_START version:v4.0.1 -->\nv4\n<!-- XQ_SQUAD_MANAGED_END -->\n');
  await put(next, '.cursor/agents/dev.md', 'dev\n');
  await put(next, '.squad/retired.json', JSON.stringify(V4_MANIFEST));
  const squad = { ...V4_SQUAD, version: '4.0.1', release_tag: 'v4.0.1' };
  await put(next, '.squad/squad.json', JSON.stringify(squad));
  await put(target, '.squad/install-state.json', JSON.stringify({
    version: '4.0.0',
    memory_schema_version: '2.0.0',
    managed_files: { '.squad/agents/lead.md': sha(lead) },
    ownership: squad.ownership,
  }));
  await upgradeManaged(target, next, 'v4.0.1', { retired: 'remove' });
  assert.equal(existsSync(path.join(target, '.squad/agents/lead.md')), false);
});

test('consumer-owned MEMORY.md survives managed and untracked upgrades', async () => {
  const starter = await readFile(path.join(DIST, '.squad/MEMORY.md'), 'utf8');
  const custom = `${starter}\n## custom\nkeep me\n`;
  const nextMemory = `${starter}\n# upstream starter change\n`;

  const run = async ({ managed }) => {
    const target = await tmp();
    const next = await tmp();
    await put(target, '.squad/MEMORY.md', custom);
    await put(target, 'AGENTS.md', '<!-- XQ_SQUAD_MANAGED_START version:v4.0.1 -->\nx\n<!-- XQ_SQUAD_MANAGED_END -->\n');
    await put(next, 'AGENTS.md', '<!-- XQ_SQUAD_MANAGED_START version:v4.1.0 -->\nv4\n<!-- XQ_SQUAD_MANAGED_END -->\n');
    await put(next, '.squad/MEMORY.md', nextMemory);
    await put(next, '.squad/project-workflow.md', 'workflow\n');
    await put(next, '.squad/retired.json', JSON.stringify(V4_MANIFEST));
    await put(next, '.squad/squad.json', JSON.stringify(V4_SQUAD));
    const managed_files = managed ? { '.squad/MEMORY.md': sha(starter) } : {};
    await put(target, '.squad/install-state.json', JSON.stringify({
      version: '4.0.1',
      managed_files,
      ownership: V4_SQUAD.ownership,
    }));
    const res = await upgradeManaged(target, next, 'v4.1.0', { retired: 'remove' });
    assert.equal(res.conflicts.length, 0, managed ? 'managed MEMORY conflicted' : 'untracked MEMORY conflicted');
    assert.equal(await readFile(path.join(target, '.squad/MEMORY.md'), 'utf8'), custom);
    assert.equal(existsSync(path.join(target, '.squad/MEMORY.md.squad-upstream')), false);
    const state = JSON.parse(await readFile(path.join(target, '.squad/install-state.json'), 'utf8'));
    assert.equal(state.managed_files['.squad/MEMORY.md'], undefined);
    assert.ok(state.managed_files['.squad/project-workflow.md']);
  };

  await run({ managed: true });
  await run({ managed: false });
});

test('unparseable hooks.json is reported and left in place', async () => {
  const target = await tmp();
  const next = await tmp();
  await put(target, '.cursor/hooks.json', '{ broken');
  await put(target, 'AGENTS.md', '<!-- XQ_SQUAD_MANAGED_START version:v3.0.0 -->\nx\n<!-- XQ_SQUAD_MANAGED_END -->\n');
  await put(next, 'AGENTS.md', '<!-- XQ_SQUAD_MANAGED_START version:v4.0.0 -->\nv4\n<!-- XQ_SQUAD_MANAGED_END -->\n');
  await put(next, '.squad/retired.json', JSON.stringify(V4_MANIFEST));
  await put(next, '.squad/squad.json', JSON.stringify(V4_SQUAD));
  await put(target, '.squad/install-state.json', JSON.stringify({
    version: '3.0.0',
    managed_files: { '.cursor/hooks.json': sha('{ broken') },
    ownership: V4_SQUAD.ownership,
  }));
  const res = await upgradeManaged(target, next, 'v4.0.0');
  assert.equal(res.conflicts.length, 1);
  assert.match(res.conflicts[0].reason, /not valid hooks config/);
  assert.equal(await readFile(path.join(target, '.cursor/hooks.json'), 'utf8'), '{ broken');
});