import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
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
// differs only where its client does: the sign-in command and the note on
// large tool results.
const stripNumber = (line) => line.replace(/^\d+\. /, '');

test('Copilot: every line the other clients get is in the Copilot text, sign-in hint aside', () => {
  for (const source of ['startup', 'resume', 'compact']) {
    const copilot = new Set(JSON.parse(sessionStart(source, ['--client=copilot'])).additionalContext.split('\n').map(stripNumber));
    const missing = sessionStart(source).split('\n').map(stripNumber)
      .filter((line) => !copilot.has(line) && !line.includes('codex mcp login'));
    assert.deepEqual(missing, [], source);
  }
});

// The startup text is two numbered steps on every client. Steps the text used
// to restate from the skills are not back: a rule kept in two places drifts,
// and a client without hooks never saw the copy here.
test('startup: two numbered steps, the same on every client', () => {
  const steps = (text) => text.split('\n').filter((line) => /^\d+\. /.test(line));
  const plain = steps(sessionStart('startup'));
  assert.deepEqual(plain.map((line) => Number(line.split('.')[0])), [1, 2]);
  assert.deepEqual(steps(JSON.parse(sessionStart('startup', ['--client=copilot'])).additionalContext), plain);
  assert.ok(sessionStart('startup').length < 1000, 'the startup text stays under 1,000 characters');
});

// Which hive the work belongs to is decided in the skills. A hive search of
// its own in the injected text is a second rule that can drift from theirs:
// the one it used to carry searched by a name inferred from the folder.
test('no session-start text carries a hive search of its own', () => {
  for (const source of ['startup', 'resume', 'compact']) {
    for (const args of [[], ['--client=copilot']]) {
      const out = sessionStart(source, args);
      const text = args.length ? JSON.parse(out).additionalContext : out;
      const end = text.indexOf('## MCP connection failures');
      assert.doesNotMatch(end < 0 ? text : text.slice(0, end), /hive_search\(|inferred project name/, `${source} ${args}`);
      assert.match(text, /^1\. Open the \*\*melxis-memory\*\* skill with the Skill tool before the first Melxis call\./m, `${source} ${args}`);
    }
  }
});

// The first skill a text names is the one that gets opened, so it has to be
// the one that carries the rules. With setup first and memory second, memory
// was opened in 10 of 80 Claude Code runs and three eval cases failed every
// time; with memory first, 87 of 87 runs passed (2026-11-23). A line that only
// says the rules live in the skills got no skill opened (0 of 87).
test('startup: the first step opens the memory skill, on every client', () => {
  for (const args of [[], ['--client=copilot']]) {
    const out = sessionStart('startup', args);
    const text = args.length ? JSON.parse(out).additionalContext : out;
    const first = text.split('\n').find((line) => /^\d+\. /.test(line));
    assert.match(first, /^1\. Open the \*\*melxis-memory\*\* skill with the Skill tool before the first Melxis call\./);
  }
});

// Which hive a piece of work belongs to is decided the same way whichever
// skill the session reaches first: memory or task during work, setup at
// onboarding. The four sentences are one text in three places, so a change to
// one is a change to all. A name match counts as one sign among the others:
// told it was no evidence, the model still saved by it (2 of 6 Copilot runs
// with nothing but the user's word "toolkit" to go on); counted equally, a
// name and a content match on different hives read as a tie, and all 8 runs
// asked instead of saving (2026-11-23). The last sentence also names the
// lone name match whose guide excludes the work: with only that hive in view
// nothing read as a tie, and 2 of 4 hook-less runs saved there without looking
// at the others; told to look at every hive first, 8 of 8 read both guides and
// asked.
const WHICH_HIVE = [
  'Know what the work is before choosing a hive: what the user says it is, or the project\'s own name — from its repository, manifest or main document. A folder name is not that name: it is often a generic word (toolkit, app, scripts) that another project\'s hive carries too.',
  'Search hives by those names — `hive_search(names: [...])` when the tool accepts `names`, otherwise one `query` per name. Identify hives by id together with `own`, never by name alone: names collide across accounts.',
  'Read `hive_context_get` for each own hive (`own: true`) that could be the one. A hive is a candidate for this work when any sign points at it: its name matches the work\'s name, or its guide or recent activity names this same project — its product, repository, package or service. These signs count equally: when every sign points at one own hive, that is this work\'s hive. When they do not settle it (no guide, little activity), search that hive\'s mels for the project\'s names: `mel_search(query: "<names>", hive_ids: ["<hive id>"])`. Work of the same kind for something else is not a sign.',
  'When the signs disagree — a hive matches only by name and its guide puts this work out of scope, or one hive fits by name and another by what it holds — or only a shared hive fits, or none does, look at every hive (`hive_search()` with no arguments), then ask the user where to save, or whether to create a hive, before the first write. When nobody can answer, leave it unsaved and say why.',
];

test('the setup, memory and task skills carry the same four steps for choosing the hive, in order', () => {
  for (const name of ['setup', 'memory', 'task']) {
    const skill = readFileSync(join(ROOT, `agent-plugin/skills/melxis-${name}/SKILL.md`), 'utf8');
    const at = WHICH_HIVE.map((sentence) => skill.indexOf(sentence));
    assert.ok(at.every((i) => i >= 0), `${name}: a sentence is missing or reworded (${at})`);
    assert.deepEqual(at, [...at].sort((a, b) => a - b), `${name}: the sentences are out of order`);
    // Each opens a numbered step, so it is read as a call to make, not as prose.
    const steps = skill.split('\n').filter((line) => /^\d+\. /.test(line));
    for (const sentence of WHICH_HIVE) {
      assert.ok(steps.some((line) => line.replace(/^\d+\. /, '').startsWith(sentence)), `${name}: not at the start of a numbered step`);
    }
  }
});

// The steps open the memory skill, for a session that reaches it without the
// hook. A rule placed late in a long skill was followed less often (the
// evidence tags, about 6,100 tokens in, were complete in one of three Copilot
// runs on 2026-11-20).
test('the memory skill opens with the hive steps and the recall call', () => {
  const skill = readFileSync(join(ROOT, 'agent-plugin/skills/melxis-memory/SKILL.md'), 'utf8');
  assert.ok(skill.slice(skill.search(/^## /m)).startsWith('## First'), 'the steps are the first section of the body');
  const steps = skill.slice(skill.indexOf('## First'), skill.indexOf('## Saving'))
    .split('\n').filter((line) => /^\d+\. /.test(line));
  assert.deepEqual(steps.map((line) => Number(line.split('.')[0])), [1, 2, 3, 4, 5]);
  assert.match(steps[4], /^5\. Call `mel_search\(/);
  assert.match(steps[4], /`mel_get` on each result that bears on the request/);
});

test('Copilot: the output says where an oversized hive_context_get result went, and names its own sign-in command', () => {
  const text = JSON.parse(sessionStart('startup', ['--client=copilot'])).additionalContext;
  assert.match(text, /saved to a file/);
  assert.match(text, /hive_context_get/);
  assert.match(JSON.parse(sessionStart('resume', ['--client=copilot'])).additionalContext, /\/mcp auth melxis/);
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
  assert.match(sessionStart('resume'), /codex mcp login melxis/);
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
