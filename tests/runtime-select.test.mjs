import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const {
  normalizeRuntime,
  pathAllowedForRuntime,
  adapterRootsForRuntime,
} = await import(path.join(ROOT, 'distribution/.squad/scripts/runtime-select.mjs'));
const { mergeCodexHooksConfig, mergeCodexHooks } = await import(
  path.join(ROOT, 'distribution/.squad/scripts/merge-codex-hooks.mjs')
);

test('runtime normalize and path filters', () => {
  assert.equal(normalizeRuntime(undefined), 'cursor');
  assert.equal(normalizeRuntime('BOTH'), 'both');
  assert.throws(() => normalizeRuntime('devin'));
  assert.equal(pathAllowedForRuntime('.cursor/rules/x.mdc', 'cursor'), true);
  assert.equal(pathAllowedForRuntime('.codex/agents/a.toml', 'cursor'), false);
  assert.equal(pathAllowedForRuntime('.agents/skills/x/SKILL.md', 'codex'), true);
  assert.equal(pathAllowedForRuntime('.cursor/agents/a.md', 'codex'), false);
  assert.equal(pathAllowedForRuntime('.squad/scripts/worktree.mjs', 'codex'), true);
  assert.deepEqual(adapterRootsForRuntime('both'), ['.cursor', '.codex', '.agents']);
});

test('codex hooks merge keeps consumer Stop and replaces squad entries', async () => {
  const dist = {
    description: 'squad',
    hooks: {
      PreToolUse: [{
        matcher: 'apply_patch',
        hooks: [{ type: 'command', command: 'node .codex/hooks/xq-squad-scope-guard.mjs' }],
      }],
      Stop: [{
        hooks: [{ type: 'command', command: 'node .codex/hooks/xq-squad-verify-reminder.mjs' }],
      }],
    },
  };
  const consumer = {
    description: 'mine',
    hooks: {
      Stop: [
        { hooks: [{ type: 'command', command: './mine.sh' }] },
        { hooks: [{ type: 'command', command: 'node .codex/hooks/xq-squad-old.mjs' }] },
      ],
    },
  };
  const merged = mergeCodexHooksConfig(consumer, dist);
  assert.equal(merged.description, 'mine');
  assert.deepEqual(merged.hooks.Stop.map((e) => e.hooks[0].command), [
    './mine.sh',
    'node .codex/hooks/xq-squad-verify-reminder.mjs',
  ]);
  assert.equal(merged.hooks.PreToolUse.length, 1);

  const d = await mkdtemp(path.join(tmpdir(), 'xq-codex-hooks-'));
  await writeFile(path.join(d, 'dist.json'), JSON.stringify(dist));
  await writeFile(path.join(d, 'hooks.json'), '{ not json');
  const res = await mergeCodexHooks(path.join(d, 'hooks.json'), path.join(d, 'dist.json'), path.join(d, 'hooks.json'));
  assert.equal(res.status, 'conflict');
  assert.equal(await readFile(path.join(d, 'hooks.json'), 'utf8'), '{ not json');
  await rm(d, { recursive: true, force: true });
});
