import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'distribution');
const {
  validatePacket,
  validateVerdict,
  buildPrompt,
  runCodexExec,
  PACKET_MARKER,
  REVIEWER_OVERRIDE,
} = await import(path.join(DIST, '.squad/scripts/goldfish-review-codex.mjs'));

const SAMPLE_PACKET = `<!-- ${PACKET_MARKER} -->
Use the \`goldfish-review\` skill. You are the goldfish reviewer only, not the Agent Lead.

### User request
fix the bug

### Acceptance criteria
- bug fixed

### Diff
diff --git a/x b/x

### Test commands
npm test
`;

test('goldfish review contract files and retired reviewer subagent', async () => {
  const workflow = await readFile(path.join(DIST, '.squad/workflows/goldfish-review.md'), 'utf8');
  assert.match(workflow, /XQ_SQUAD_GOLDFISH_REVIEW_PACKET/);
  assert.match(workflow, /### User request/);
  assert.match(workflow, /### Acceptance criteria/);
  assert.match(workflow, /### Diff/);
  assert.match(workflow, /### Test commands/);
  assert.match(workflow, /side chat/i);
  assert.match(workflow, /Task subagent/i);
  assert.match(workflow, /codex exec --sandbox read-only --ephemeral/);
  assert.match(workflow, /goldfish-review-codex\.mjs/);
  assert.match(workflow, /never resume|Never `codex exec resume`|never `codex\s+fork`/i);
  assert.match(workflow, /Cursor[\s\S]*unchanged|v3\.0\.0 flow/i);

  const lead = await readFile(path.join(DIST, '.squad/agents/lead.md'), 'utf8');
  assert.match(lead, /REVIEW/);
  assert.match(lead, /goldfish-review/);
  assert.match(lead, /never embody the reviewer/i);
  assert.match(lead, /except.*reviewer/i);
  assert.match(lead, /goldfish-review-codex\.mjs/);
  assert.match(lead, /--ephemeral/);

  const rule = await readFile(path.join(DIST, '.cursor/rules/xq-squad.mdc'), 'utf8');
  assert.doesNotMatch(rule, /reviewer.*subagents in/);
  assert.match(rule, /goldfish-review/);

  const retired = JSON.parse(await readFile(path.join(DIST, '.squad/retired.json'), 'utf8'));
  assert.ok(
    retired.retired.some((e) => e.path === '.cursor/agents/reviewer.md' && e.since === '3.0.0'),
  );

  for (const rel of ['.cursor/skills/goldfish-review/SKILL.md', '.agents/skills/goldfish-review/SKILL.md']) {
    const skill = await readFile(path.join(DIST, rel), 'utf8');
    assert.match(skill, /not\*\* the Agent/);
    assert.match(skill, /goldfish-review/);
    assert.match(skill, /read-only/);
  }
});

test('codex goldfish helper validates packet and verdict; builds Lead-suppressing prompt', () => {
  assert.equal(validatePacket(SAMPLE_PACKET), null);
  assert.match(validatePacket('no marker'), /missing/);
  assert.match(validatePacket(`<!-- ${PACKET_MARKER} -->\n### User request\n`), /Acceptance criteria/);

  const okVerdict = `## Findings\n| Severity | Location | Issue | Fix |\n|---|---|---|---|\n\n## Review status\n- Correctness: ok\n- Tests verified: yes\n- Overall: approve\n`;
  assert.equal(validateVerdict(okVerdict), null);
  assert.match(validateVerdict('## Findings\n'), /Review status/);
  assert.match(validateVerdict('## Findings\n## Review status\n- Overall: maybe\n'), /Overall/);

  const prompt = buildPrompt(SAMPLE_PACKET);
  assert.match(prompt, /CRITICAL OVERRIDE/);
  assert.ok(prompt.includes(REVIEWER_OVERRIDE.trim()));
  assert.ok(prompt.includes(PACKET_MARKER));
  assert.match(prompt, /Ignore Agent Lead/);
  assert.match(prompt, /Do not spawn custom agents/);
});

test('codex goldfish helper invokes read-only ephemeral exec and fails closed', () => {
  const calls = [];
  const spawn = (cmd, args, opts) => {
    calls.push({ cmd, args, opts });
    return { status: 0, stdout: `## Findings\n\n## Review status\n- Correctness: ok\n- Tests verified: yes\n- Overall: approve\n`, stderr: '' };
  };
  const result = runCodexExec('prompt', { spawn });
  assert.equal(result.status, 0);
  assert.equal(calls[0].cmd, 'codex');
  assert.deepEqual(calls[0].args.slice(0, 4), ['exec', '--sandbox', 'read-only', '--ephemeral']);
  assert.equal(calls[0].args[4], 'prompt');

  const missing = runCodexExec('p', {
    spawn: () => ({ status: null, error: Object.assign(new Error('gone'), { code: 'ENOENT' }), stdout: '', stderr: '' }),
  });
  assert.equal(missing.error.code, 'ENOENT');

  const bad = runCodexExec('p', {
    spawn: () => ({ status: 2, stdout: 'not a verdict', stderr: 'boom' }),
  });
  assert.equal(bad.status, 2);
  assert.match(validateVerdict(bad.stdout), /Findings/);
});
