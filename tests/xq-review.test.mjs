import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  validatePacket,
  validateVerdict,
  buildPasteReadyPrompt,
  PACKET_MARKER,
  PACKET_SECTIONS,
} from '../distribution/.squad/scripts/xq-review-packet.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'distribution');

const SAMPLE_PACKET = `<!-- ${PACKET_MARKER} -->
### User request
Ship feature X

### Acceptance criteria
- Feature X works

### Diff
diff --git a/a b/a

### Test commands
npm test
`;

test('xq-review skill contract: timing, packet, verdict, fresh chat, no subagent', async () => {
  for (const rel of ['.cursor/skills/xq-review/SKILL.md', '.agents/skills/xq-review/SKILL.md']) {
    const skill = await readFile(path.join(DIST, rel), 'utf8');
    assert.match(skill, /after.*integrat/i);
    assert.match(skill, /verification commands/i);
    assert.match(skill, /new.*Cursor chat/i);
    assert.match(skill, /spike #35/i);
    assert.match(skill, /paste-ready/i);
    assert.match(skill, /No reviewer subagent|never a reviewer subagent/i);
    assert.match(skill, /APPROVED/);
    assert.match(skill, /CHANGES_REQUESTED/);
    assert.match(skill, /Re-review/i);
    for (const heading of PACKET_SECTIONS) {
      const name = heading.replace('### ', '');
      assert.match(skill, new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    }
    assert.match(skill, /diff range|file list/i);
    assert.doesNotMatch(skill, /codex exec/i);
    assert.match(skill, /fresh Cloud Agent worker/i);
    assert.match(skill, /XQ_SQUAD_PROJECT_WORKER/);
    assert.match(skill, /outside and before/);
    assert.match(skill, /Read-only reviewer precedence/);
    assert.match(skill, /dev-change.*test-verify|test-verify.*dev-change/);
    assert.match(skill, /stop and report the conflict/);
    assert.match(skill, /new.*Cloud Agent worker/i);
    assert.match(skill, /Never resume a prior reviewer chat or worker/);
    assert.match(skill, /directly to the coordinator/);
  }
});

test('xq-review packet and verdict validation', () => {
  assert.equal(validatePacket(SAMPLE_PACKET), null);
  assert.match(validatePacket('no marker'), /marker/);
  assert.match(validatePacket(`<!-- ${PACKET_MARKER} -->\n### User request\nx`), /Acceptance criteria/);

  const ok = `## Findings\n| Severity | Location | Issue | Fix |\n|---|---|---|---|\n\n## Review status\n- Correctness: ok\n- Tests verified: yes\n\n## Verdict\nAPPROVED\n`;
  assert.equal(validateVerdict(ok), null);

  const changes = ok.replace('APPROVED', 'CHANGES_REQUESTED');
  assert.equal(validateVerdict(changes), null);
  assert.match(validateVerdict('## Findings\n'), /Verdict/);
  assert.match(validateVerdict(`${ok.replace('APPROVED', 'approve')}`), /Verdict/);

  const prompt = buildPasteReadyPrompt(SAMPLE_PACKET);
  assert.match(prompt, /xq-review/);
  assert.ok(prompt.includes(PACKET_MARKER));
});

test('xq-run references xq-review packet fields and paste flow', async () => {
  const run = await readFile(path.join(DIST, '.cursor/skills/xq-run/SKILL.md'), 'utf8');
  assert.match(run, /### User request/);
  assert.match(run, /### Acceptance criteria/);
  assert.match(run, /### Diff/);
  assert.match(run, /### Test commands/);
  assert.match(run, /xq-review/);
  assert.match(run, /APPROVED|CHANGES_REQUESTED/);
  assert.match(run, /paste-ready/i);
});