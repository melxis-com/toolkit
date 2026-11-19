import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

// Hook text over a client's limit does not lose its tail; it loses almost
// everything. Claude Code replaces a hook string over 10,000 characters with a
// file path and a preview of the first 2,000 (hooks reference, read
// 2026-11-17). Codex replaces a hook message over 2,500 tokens with a head and
// tail preview, and it estimates tokens as UTF-8 bytes / 4, so its limit is
// 10,000 bytes (codex-rs hooks/src/output_spill.rs and
// utils/string/src/truncate.rs, read 2026-11-17) — a tokenizer count is not
// the quantity it checks. Both limits are therefore 10,000, one in characters
// and one in bytes, and the test holds both measures to the same budget.
//
// The text has a fixed length: nothing grows at run time, so the margin is not
// for variance. 9,700 keeps 3% free for what the references leave open (which
// unit Claude Code counts as a character, whether a wrapper is counted), and
// makes an addition fail here before a client drops the text.
//
// Length does not say whether a sentence is still followed. That is read from
// eval records of the whole text, since one more sentence can cost another its
// effect.
const ROOT = new URL('../../', import.meta.url).pathname;
const BUDGET = 9700;

for (const policy of ['auto', 'smart', 'confirm']) {
  for (const source of ['startup', 'resume', 'compact', 'clear']) {
    test(`SessionStart ${source} output under ${policy} stays within the hook budget`, () => {
      const out = execFileSync(process.execPath, [join(ROOT, 'agent-plugin/scripts/on_session_start.mjs')], {
        input: JSON.stringify({ source }),
        env: { ...process.env, MELXIS_WRITE_POLICY: policy },
        encoding: 'utf8',
      });
      assert.ok(out.length <= BUDGET, `${out.length} chars > ${BUDGET}`);
      const bytes = Buffer.byteLength(out, 'utf8');
      assert.ok(bytes <= BUDGET, `${bytes} bytes > ${BUDGET}`);
    });
  }
}

// GitHub Copilot has no limit near this size: the hooks reference bounds hook
// output at 10 MiB, and Copilot CLI 1.0.112 delivered 11,184 bytes of
// additionalContext whole (2026-11-17). An earlier version of this test held
// Copilot to 6,144 bytes for a 10 KB cap that turned out not to exist. Copilot
// gets the shared text, so the budget above already bounds it; what is checked
// here is the shape Copilot reads. Copilot sends "new" for a fresh session.
for (const policy of ['auto', 'smart', 'confirm']) {
  for (const source of ['startup', 'new', 'resume', 'compact', 'clear']) {
    test(`Copilot sessionStart ${source} output under ${policy} is JSON with one key`, () => {
      const out = execFileSync(process.execPath, [join(ROOT, 'agent-plugin/scripts/on_session_start.mjs'), '--client=copilot'], {
        input: JSON.stringify({ source, sessionId: 's', cwd: '/tmp', initialPrompt: 'hi "there"\n' }),
        env: { ...process.env, MELXIS_WRITE_POLICY: policy },
        encoding: 'utf8',
      });
      const parsed = JSON.parse(out);
      assert.deepEqual(Object.keys(parsed), ['additionalContext']);
      assert.ok(parsed.additionalContext.length > 0);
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

// One text for every client: a rule dropped from one client's copy is a rule
// that client's users lose (the shorter Copilot text lost rules in 4 of 87
// eval runs on Claude Code where this text lost none, 2026-11-18). Copilot
// differs only where its client does: the sign-in command, the two steps
// measured there, the note on large tool results, and the step numbers.
const stripNumber = (line) => line.replace(/^\d+\. /, '');

test('Copilot: every line the other clients get is in the Copilot text, sign-in hint aside', () => {
  for (const source of ['startup', 'resume', 'compact']) {
    const copilot = new Set(JSON.parse(sessionStart(source, ['--client=copilot'])).additionalContext.split('\n').map(stripNumber));
    const missing = sessionStart(source).split('\n').map(stripNumber)
      .filter((line) => !copilot.has(line) && !line.includes('codex mcp login'));
    assert.deepEqual(missing, [], source);
  }
});

test('Copilot: the startup steps are numbered 1-10 with the folder check and the recall call as 4 and 5', () => {
  const steps = JSON.parse(sessionStart('startup', ['--client=copilot'])).additionalContext
    .split('\n').filter((line) => /^\d+\. /.test(line));
  assert.deepEqual(steps.map((line) => Number(line.split('.')[0])), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.match(steps[3], /^4\. Check what step 3 returned against this folder/);
  assert.match(steps[3], /`hive_search\(\)` with no arguments/);
  assert.match(steps[4], /^5\. Then, before answering the first request, call `mel_search\(/);
  // The steps refer to each other only by numbers that the insert does not move.
  const refs = steps.join('\n').match(/step \d+/g) ?? [];
  assert.deepEqual(refs.filter((ref) => Number(ref.slice(5)) > 3), []);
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

// Under the confirm policy the text names the tools that wait for a yes. A
// write tool missing from that list is one the agent may call unasked:
// task_note and task_patch were missing until 2026-11-16, found only because a
// new sentence started asking for a task_note. Hive creation is left out on
// purpose — it asks the user under every policy, said in the rules block.
const WRITE_TOOLS = [
  'mel_create', 'mel_update', 'mel_patch', 'mel_delete', 'mel_link_create', 'mel_link_delete',
  'task_create', 'task_update', 'task_patch', 'task_note', 'task_delete',
  'hive_create', 'hive_update', 'guide_edit', 'guide_patch',
];

test('the confirm policy names every write tool', () => {
  const out = execFileSync(process.execPath, [join(ROOT, 'agent-plugin/scripts/on_session_start.mjs')], {
    input: JSON.stringify({ source: 'startup' }),
    env: { ...process.env, MELXIS_WRITE_POLICY: 'confirm' },
    encoding: 'utf8',
  });
  const block = out.slice(out.indexOf('## Write policy: confirm'));
  const expected = WRITE_TOOLS.filter((tool) => !['hive_create', 'hive_update'].includes(tool));
  assert.deepEqual(expected.filter((tool) => !block.includes(`\`${tool}\``)), []);
});
