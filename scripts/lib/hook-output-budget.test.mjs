import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

// Hook text reaches the model only up to a cap: Claude Code truncates hook
// context at 10,000 characters, and Codex spills a hook message over roughly
// 2,500 tokens to a file and shows only an excerpt. The budget keeps headroom
// below the Claude cap for every session source and write policy, so a later
// addition fails here instead of being cut off silently. 9,000 keeps a tenth
// of the Claude cap free.
const ROOT = new URL('../../', import.meta.url).pathname;
const BUDGET_CHARS = 9000;

for (const policy of ['auto', 'smart', 'confirm']) {
  for (const source of ['startup', 'resume', 'compact', 'clear']) {
    test(`SessionStart ${source} output under ${policy} stays within the hook budget`, () => {
      const out = execFileSync(process.execPath, [join(ROOT, 'agent-plugin/scripts/on_session_start.mjs')], {
        input: JSON.stringify({ source }),
        env: { ...process.env, MELXIS_WRITE_POLICY: policy },
        encoding: 'utf8',
      });
      assert.ok(out.length <= BUDGET_CHARS, `${out.length} chars > ${BUDGET_CHARS}`);
    });
  }
}

// GitHub Copilot caps the context that sessionStart hooks add at 10 KB in
// total, measured on the text inside `additionalContext`. The cap is shared by
// every sessionStart hook of every plugin the user has installed, and a hook
// whose text would push the total over it is dropped whole, not truncated
// (Copilot CLI 1.0.109 runtime). Copilot therefore gets a shorter text of its
// own, and the budget keeps it at 60% of the cap so another plugin's hook
// still fits beside it. Copilot sends "new" for a fresh session.
const COPILOT_BUDGET_BYTES = 6144;

for (const policy of ['auto', 'smart', 'confirm']) {
  for (const source of ['startup', 'new', 'resume', 'compact', 'clear']) {
    test(`Copilot sessionStart ${source} output under ${policy} is JSON within the Copilot budget`, () => {
      const out = execFileSync(process.execPath, [join(ROOT, 'agent-plugin/scripts/on_session_start.mjs'), '--client=copilot'], {
        input: JSON.stringify({ source, sessionId: 's', cwd: '/tmp', initialPrompt: 'hi "there"\n' }),
        env: { ...process.env, MELXIS_WRITE_POLICY: policy },
        encoding: 'utf8',
      });
      const parsed = JSON.parse(out);
      assert.deepEqual(Object.keys(parsed), ['additionalContext']);
      const bytes = Buffer.byteLength(parsed.additionalContext, 'utf8');
      assert.ok(bytes <= COPILOT_BUDGET_BYTES, `${bytes} bytes > ${COPILOT_BUDGET_BYTES}`);
    });
  }
}

function sessionStart(source, args = [], input) {
  return execFileSync(process.execPath, [join(ROOT, 'agent-plugin/scripts/on_session_start.mjs'), ...args], {
    input: input ?? JSON.stringify({ source }),
    env: { ...process.env, MELXIS_WRITE_POLICY: 'auto' },
    encoding: 'utf8',
  });
}

test('Copilot: a "new" session gets the same text as "startup"', () => {
  assert.equal(sessionStart('new', ['--client=copilot']), sessionStart('startup', ['--client=copilot']));
  assert.match(JSON.parse(sessionStart('new', ['--client=copilot'])).additionalContext, /^## Melxis Session Bootstrap/);
  assert.match(JSON.parse(sessionStart('resume', ['--client=copilot'])).additionalContext, /^## Melxis Session Resumed/);
});

test('Copilot: the shorter text keeps the hive steps and names both skills', () => {
  const copilot = JSON.parse(sessionStart('startup', ['--client=copilot'])).additionalContext;
  const full = sessionStart('startup');
  for (const step of ['1. Call `hive_search(', '2. Resolve the project\'s hive set', 'Until step 1 runs']) {
    const line = full.split('\n').find((l) => l.startsWith(step));
    assert.ok(line && copilot.includes(line), step);
  }
  assert.match(copilot, /hive_context_get\(hive_id/);
  assert.match(copilot, /skip it only when/);
  assert.match(copilot, /\*\*melxis-memory\*\* skill/);
  assert.match(copilot, /\*\*melxis-task\*\* skill/);
  assert.match(copilot, /need no narration/);
});

test('Copilot: the output says where an oversized hive_context_get result went, and names its own sign-in command', () => {
  const text = JSON.parse(sessionStart('startup', ['--client=copilot'])).additionalContext;
  assert.match(text, /saved to a file/);
  assert.match(text, /hive_context_get/);
  assert.match(text, /\/mcp auth melxis/);
  assert.doesNotMatch(text, /codex mcp login/);
});

test('Copilot: unreadable stdin still yields valid JSON', () => {
  const parsed = JSON.parse(sessionStart(undefined, ['--client=copilot'], 'not json'));
  assert.match(parsed.additionalContext, /^## Melxis Session Bootstrap/);
});

test('other clients: the output stays plain text without the Copilot section', () => {
  const text = sessionStart('startup');
  assert.match(text, /^## Melxis Session Bootstrap/);
  assert.doesNotMatch(text, /Large tool results in this client|\/mcp auth melxis/);
  assert.match(text, /codex mcp login melxis/);
});
