import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createTaskWorktree,
  listTaskWorktrees,
  integrateTasks,
  loadState,
  WorktreeError,
} from '../distribution/.squad/scripts/worktree.mjs';
import {
  runCleanup,
  closeoutChecklist,
  CleanupError,
} from '../distribution/.squad/scripts/cleanup.mjs';

const SCRIPTS = fileURLToPath(new URL('../distribution/.squad/scripts/', import.meta.url));

function git(args, cwd) {
  return execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8' }).trim();
}

function setupRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'xq-v4-wt-'));
  git(['init', '-b', 'main'], dir);
  mkdirSync(join(dir, '.squad', 'scripts'), { recursive: true });
  for (const name of ['delivery-worktree.mjs', 'worktree.mjs', 'cleanup.mjs']) {
    writeFileSync(
      join(dir, '.squad/scripts', name),
      readFileSync(join(SCRIPTS, name)),
    );
  }
  writeFileSync(join(dir, 'base.txt'), 'base\n');
  git(['add', 'base.txt'], dir);
  git(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-m', 'init'], dir);
  return dir;
}

function runCli(script, args, cwd) {
  const out = execFileSync('node', [join(SCRIPTS, script), ...args], {
    cwd,
    encoding: 'utf8',
  }).trim();
  return JSON.parse(out);
}

test('parallel dev and test worktrees', async () => {
  const repo = setupRepo();
  const dev = await createTaskWorktree(repo, 'dev-api');
  const test = await createTaskWorktree(repo, 'test-api');
  assert.notEqual(dev.worktreePath, test.worktreePath);
  assert.match(dev.branch, /^xq-run\/dev-api$/);
  assert.match(test.branch, /^xq-run\/test-api$/);
  const listed = await listTaskWorktrees(repo);
  assert.equal(listed.length, 2);
});

test('test-first ordering is independent creates on same base', async () => {
  const repo = setupRepo();
  await createTaskWorktree(repo, 'test-first');
  await createTaskWorktree(repo, 'dev-after');
  const state = await loadState(repo);
  assert.ok(state.tasks['test-first']);
  assert.ok(state.tasks['dev-after']);
});

test('integrate reports merge conflicts and aborts without blind resolution', async () => {
  const repo = setupRepo();
  await createTaskWorktree(repo, 'dev-side');
  await createTaskWorktree(repo, 'test-side');
  const devWt = join(repo, '.squad/worktrees/dev-side');
  const testWt = join(repo, '.squad/worktrees/test-side');
  writeFileSync(join(devWt, 'shared.txt'), 'from dev\n');
  git(['add', 'shared.txt'], devWt);
  git(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-m', 'dev'], devWt);
  writeFileSync(join(testWt, 'shared.txt'), 'from test\n');
  git(['add', 'shared.txt'], testWt);
  git(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-m', 'test'], testWt);

  await assert.rejects(
    () => integrateTasks(repo, { taskIds: ['dev-side', 'test-side'] }),
    (err) => err instanceof WorktreeError && err.code === 'MERGE_CONFLICT',
  );

  const status = git(['status', '--porcelain'], repo);
  assert.ok(!/^UU |^AA /m.test(status), 'conflict markers should not remain after abort');
});

test('integrate merges cleanly when changes are disjoint', async () => {
  const repo = setupRepo();
  await createTaskWorktree(repo, 'dev-only');
  await createTaskWorktree(repo, 'test-only');
  const devWt = join(repo, '.squad/worktrees/dev-only');
  const testWt = join(repo, '.squad/worktrees/test-only');
  writeFileSync(join(devWt, 'dev.txt'), 'd\n');
  git(['add', 'dev.txt'], devWt);
  git(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-m', 'd'], devWt);
  writeFileSync(join(testWt, 'test.txt'), 't\n');
  git(['add', 'test.txt'], testWt);
  git(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-m', 't'], testWt);

  const result = await integrateTasks(repo, { taskIds: ['dev-only', 'test-only'] });
  assert.deepEqual(result.integrated.sort(), ['dev-only', 'test-only']);
  assert.ok(existsSync(join(repo, 'dev.txt')));
  assert.ok(existsSync(join(repo, 'test.txt')));
});

test('cleanup refuses without --verified and succeeds with it', async () => {
  const repo = setupRepo();
  await createTaskWorktree(repo, 'to-clean');
  await assert.rejects(
    () => runCleanup(repo, { verified: false }),
    (err) => err instanceof CleanupError && err.code === 'VERIFICATION_REQUIRED',
  );

  let denied = '';
  try {
    execFileSync('node', [join(SCRIPTS, 'cleanup.mjs')], { cwd: repo, encoding: 'utf8' });
    assert.fail('cleanup CLI should exit non-zero without --verified');
  } catch (err) {
    denied = `${err.stdout || ''}${err.stderr || ''}${err.message || ''}`;
  }
  assert.match(denied, /VERIFICATION_REQUIRED/);

  const ok = runCli('cleanup.mjs', ['--verified'], repo);
  assert.equal(ok.status, 'OK');
  assert.deepEqual(ok.removedWorktrees, ['to-clean']);
  assert.equal((await listTaskWorktrees(repo)).length, 0);
});

test('closeout checklist mentions linked issues', () => {
  const c = closeoutChecklist([50, 54]);
  assert.ok(c.closeLinkedIssues.some((line) => line.includes('#50')));
  assert.ok(c.closeLinkedIssues.some((line) => line.includes('#54')));
});