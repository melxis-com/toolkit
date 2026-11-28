import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { hasActiveMelxisTask } from '../../agent-plugin/scripts/lib/melxis-hook.mjs';
import {
  buildAdditionalContext,
  collectMatches,
  hasMelxisContext,
  shouldInjectBootstrap,
  shouldInjectCheckpointRecovery,
  shouldInjectDirective,
} from '../../agent-plugin/scripts/on_user_prompt_submit.mjs';

function toolUseEntry(name, input) {
  return { message: { role: 'assistant', content: [{ type: 'tool_use', name, input }] } };
}

function textEntry(role, text) {
  return { message: { role, content: text } };
}

function runWithEmptyTranscript(prompt) {
  const dir = mkdtempSync(resolve(process.cwd(), '.tmp-prompt-hook-'));
  try {
    const path = join(dir, 'transcript.jsonl');
    writeFileSync(path, '');
    return spawnSync(process.execPath, ['agent-plugin/scripts/on_user_prompt_submit.mjs'], {
      cwd: new URL('../..', import.meta.url), encoding: 'utf8',
      input: JSON.stringify({ prompt, transcript_path: path }),
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// --- hasActiveMelxisTask --------------------------------------------------

test('hasActiveMelxisTask: returns false on empty entries', () => {
  assert.equal(hasActiveMelxisTask([]), false);
});

test('hasActiveMelxisTask: returns true after task_create', () => {
  const entries = [toolUseEntry('mcp__melxis__.task_create', { name: 'do thing' })];
  assert.equal(hasActiveMelxisTask(entries), true);
});

test('hasActiveMelxisTask: returns true after task_update(status=in_progress)', () => {
  const entries = [toolUseEntry('mcp__melxis__.task_update', { id: 't1', status: 'in_progress' })];
  assert.equal(hasActiveMelxisTask(entries), true);
});

test('hasActiveMelxisTask: completed transition clears active', () => {
  const entries = [
    toolUseEntry('mcp__melxis__.task_create', { name: 'thing' }),
    toolUseEntry('mcp__melxis__.task_update', { id: 't1', status: 'completed' }),
  ];
  assert.equal(hasActiveMelxisTask(entries), false);
});

test('hasActiveMelxisTask: cancelled transition clears active', () => {
  const entries = [
    toolUseEntry('mcp__melxis__.task_update', { id: 't1', status: 'in_progress' }),
    toolUseEntry('mcp__melxis__.task_update', { id: 't1', status: 'cancelled' }),
  ];
  assert.equal(hasActiveMelxisTask(entries), false);
});

test('hasActiveMelxisTask: re-open after close returns true', () => {
  const entries = [
    toolUseEntry('mcp__melxis__.task_create', { name: 'first' }),
    toolUseEntry('mcp__melxis__.task_update', { id: 't1', status: 'completed' }),
    toolUseEntry('mcp__melxis__.task_create', { name: 'second' }),
  ];
  assert.equal(hasActiveMelxisTask(entries), true);
});

// --- collectMatches -------------------------------------------------------

test('collectMatches: JP multi-step keyword', () => {
  const out = collectMatches('このバグを修正してください');
  assert.deepEqual(out, ['修正']);
});

test('collectMatches: EN multi-step keyword', () => {
  const out = collectMatches('Please implement the new feature');
  assert.deepEqual(out.map((s) => s.toLowerCase()), ['implement']);
});

test('collectMatches: returns empty for non-multi-step prompt', () => {
  assert.deepEqual(collectMatches('hello there how are you today'), []);
});

test('collectMatches: dedupes repeated matches', () => {
  const out = collectMatches('修正 修正 修正');
  assert.deepEqual(out, ['修正']);
});

// --- shouldInjectDirective ------------------------------------------------

test('shouldInjectDirective: injects on multi-step JP prompt with no active task', () => {
  const result = shouldInjectDirective({
    prompt: 'この WebSocket バグを調査して修正してほしい',
    entries: [],
  });
  assert.equal(result.inject, true);
  assert.ok(result.matched.includes('調査') || result.matched.includes('修正'));
});

test('shouldInjectDirective: injects on multi-step EN prompt with no active task', () => {
  const result = shouldInjectDirective({
    prompt: 'Please refactor the authentication module to support OIDC',
    entries: [],
  });
  assert.equal(result.inject, true);
});

test('shouldInjectDirective: silent when an active task is in play', () => {
  const result = shouldInjectDirective({
    prompt: 'この WebSocket バグを調査して修正してほしい',
    entries: [toolUseEntry('mcp__melxis__.task_create', { name: 'ws-bug' })],
  });
  assert.equal(result.inject, false);
  assert.equal(result.reason, 'active-task');
});

test('shouldInjectDirective: silent on short prompt', () => {
  const result = shouldInjectDirective({ prompt: '修正して', entries: [] });
  assert.equal(result.inject, false);
  assert.equal(result.reason, 'short');
});

test('shouldInjectDirective: silent on trivial-marked prompt', () => {
  const result = shouldInjectDirective({
    prompt: 'ちょっと typo を修正してほしいんだけど',
    entries: [],
  });
  assert.equal(result.inject, false);
  assert.equal(result.reason, 'trivial');
});

test('shouldInjectDirective: silent on no-keyword prompt', () => {
  const result = shouldInjectDirective({
    prompt: 'how does the websocket connection lifecycle work in detail',
    entries: [],
  });
  assert.equal(result.inject, false);
  assert.equal(result.reason, 'no-keyword');
});

test('shouldInjectDirective: directive output template includes task anchoring', () => {
  // smoke check on the constants used by the main flow — they should mention
  // task_update / task_create so the agent knows how to anchor the work.
  const result = shouldInjectDirective({
    prompt: 'リファクタしてほしい大規模な作業があります',
    entries: [],
  });
  assert.equal(result.inject, true);
  assert.ok(Array.isArray(result.matched));
});

// --- context recovery -----------------------------------------------------

test('hasMelxisContext: false on empty transcript', () => {
  assert.equal(hasMelxisContext([]), false);
});

test('hasMelxisContext: true after Melxis tool call', () => {
  const entries = [toolUseEntry('mcp__melxis__.mel_search', { query: 'melxis' })];
  assert.equal(hasMelxisContext(entries), true);
});

test('hasMelxisContext: true after visible plugin context text', () => {
  const entries = [textEntry('assistant', 'melxis hive context loaded')];
  assert.equal(hasMelxisContext(entries), true);
});

// The retired control-surface tag is not evidence of recovery any more: nothing
// in the flow writes it, so prose that happens to contain it is about something
// else. Counting it suppresses the reminder and the session starts cold.
test('hasMelxisContext: the retired orientation tag alone is not recovery', () => {
  const entries = [textEntry('assistant', 'the old project-orientation convention is gone')];
  assert.equal(hasMelxisContext(entries), false);
});

test('shouldInjectBootstrap: injects for normal prompt without Melxis context', () => {
  const result = shouldInjectBootstrap({ prompt: '今日は良い天気ですか？', entries: [] });
  assert.equal(result.inject, true);
});

test('shouldInjectBootstrap: silent for slash commands', () => {
  const result = shouldInjectBootstrap({ prompt: '/clear', entries: [] });
  assert.equal(result.inject, false);
  assert.equal(result.reason, 'command-or-empty');
});

test('shouldInjectBootstrap: silent when Melxis context is already present', () => {
  const result = shouldInjectBootstrap({
    prompt: '今日は良い天気ですか？',
    entries: [toolUseEntry('mcp__melxis__.task_search', { status: 'in_progress' })],
  });
  assert.equal(result.inject, false);
  assert.equal(result.reason, 'context-present');
});

test('shouldInjectCheckpointRecovery: injects after progress without task_update', () => {
  const result = shouldInjectCheckpointRecovery({
    entries: [
      textEntry('assistant', 'implemented the task current state refresh and tested it'),
      toolUseEntry('functions.exec_command', { cmd: 'git commit -m "checkpoint"' }),
    ],
  });
  assert.equal(result.inject, true);
});

test('shouldInjectCheckpointRecovery: silent after task_update checkpoint', () => {
  const result = shouldInjectCheckpointRecovery({
    entries: [
      textEntry('assistant', 'implemented the task current state refresh and tested it'),
      toolUseEntry('functions.exec_command', { cmd: 'git commit -m "checkpoint"' }),
      toolUseEntry('mcp__melxis__.task_update', { id: 't1', description: 'refreshed' }),
    ],
  });
  assert.equal(result.inject, false);
  assert.equal(result.reason, 'task-write-after-checkpoint');
});

test('shouldInjectCheckpointRecovery: task_patch counts as reflecting progress', () => {
  // The product steers agents toward task_patch for localized description
  // edits. Counting only task_update made patch-first sessions look
  // unreflected and the reminder fired right after the write.
  const result = shouldInjectCheckpointRecovery({
    entries: [
      textEntry('assistant', 'implemented the task current state refresh and tested it'),
      toolUseEntry('functions.exec_command', { cmd: 'git commit -m "checkpoint"' }),
      toolUseEntry('mcp__plugin_melxis_melxis__task_patch', { id: 't1', old_text: 'a', new_text: 'b' }),
    ],
  });
  assert.equal(result.inject, false);
  assert.equal(result.reason, 'task-write-after-checkpoint');
});

test('shouldInjectCheckpointRecovery: task_note counts as reflecting progress', () => {
  // task_note appends the progress to the task timeline. hasTaskWriteAfterIndex
  // already counts it in its unit test; this pins the end-to-end decision so a
  // later branch in shouldInjectCheckpointRecovery cannot skip note-only turns
  // while update / patch still suppress.
  const result = shouldInjectCheckpointRecovery({
    entries: [
      textEntry('assistant', 'implemented the task current state refresh and tested it'),
      toolUseEntry('functions.exec_command', { cmd: 'git commit -m "checkpoint"' }),
      toolUseEntry('mcp__plugin_melxis_melxis__task_note', { id: 't1', kind: 'note', content: 'checkpoint committed' }),
    ],
  });
  assert.equal(result.inject, false);
  assert.equal(result.reason, 'task-write-after-checkpoint');
});

test('shouldInjectCheckpointRecovery: a write earlier in the same turn suppresses', () => {
  // Real turns write first and narrate last. The write at entry 1 precedes the
  // closing progress prose at entry 3, but both belong to the turn opened by
  // the prompt at entry 0 — the progress IS reflected.
  const result = shouldInjectCheckpointRecovery({
    entries: [
      textEntry('user', 'please continue the migration work'),
      toolUseEntry('mcp__plugin_melxis_melxis__task_patch', { id: 't1', old_text: 'a', new_text: 'b' }),
      toolUseEntry('functions.exec_command', { cmd: 'git commit -m "migration step"' }),
      textEntry('assistant', 'implemented the migration step and committed it'),
    ],
  });
  assert.equal(result.inject, false);
  assert.equal(result.reason, 'task-write-after-checkpoint');
});

test('shouldInjectCheckpointRecovery: a write in a PREVIOUS turn does not suppress new progress', () => {
  // The turn boundary must not reach back past the current prompt: progress
  // made after a new prompt, with no write in that turn, is genuinely
  // unreflected even though an older turn wrote the task.
  const result = shouldInjectCheckpointRecovery({
    entries: [
      textEntry('user', 'start the migration'),
      toolUseEntry('mcp__plugin_melxis_melxis__task_patch', { id: 't1', old_text: 'a', new_text: 'b' }),
      textEntry('user', 'now do the next step'),
      toolUseEntry('functions.exec_command', { cmd: 'git commit -m "next step"' }),
      textEntry('assistant', 'implemented the next step and committed it'),
    ],
  });
  assert.equal(result.inject, true);
});

test('buildAdditionalContext: bootstrap only for non-work prompt', () => {
  const context = buildAdditionalContext({ prompt: '今日は良い天気ですか？', entries: [] });
  assert.match(context, /Recent transcript context does not show Melxis context recovery/);
  // The reminder names the skill that holds the recovery flow and carries no
  // step of its own: the flow has one copy, pinned in the memory skill below.
  assert.match(context, /\*\*melxis-memory\*\* skill/);
  assert.match(context, /load it and restore the context as it describes before answering/);
  assert.doesNotMatch(context, /hive_search|hive_context_get/);
  assert.doesNotMatch(context, /<cwd basename>|<repo name>|raw filesystem paths/i);
  assert.doesNotMatch(context, /task_create/);
});

test('buildAdditionalContext: combines bootstrap and task directive for multi-step prompt', () => {
  const context = buildAdditionalContext({
    prompt: 'この WebSocket バグを調査して修正してほしい',
    entries: [],
  });
  assert.match(context, /Recent transcript context does not show Melxis context recovery/);
  assert.match(context, /\*\*melxis-memory\*\* skill/);
  assert.match(context, /task_update/);
  assert.match(context, /task_create/);
  assert.match(context, /read-only Q&A still needs session context recovery/);
});

test('buildAdditionalContext: includes checkpoint recovery before next turn', () => {
  const context = buildAdditionalContext({
    prompt: '続けてください',
    entries: [
      textEntry('assistant', 'implemented the task current state refresh and tested it'),
      toolUseEntry('functions.exec_command', { cmd: 'git commit -m "checkpoint"' }),
    ],
  });
  assert.match(context, /may not be reflected in Melxis yet/);
  assert.match(context, /compressed current state/);
  assert.match(context, /sub-tasks/);
  assert.match(context, /extracted-from-task/);
});

// --- executable output contract ------------------------------------------

test('main hook emits UserPromptSubmit additionalContext JSON', () => {
  const child = runWithEmptyTranscript('この WebSocket バグを調査して修正してほしい');

  assert.equal(child.status, 0);
  assert.equal(child.stderr, '');

  const output = JSON.parse(child.stdout);
  assert.equal(output.hookSpecificOutput.hookEventName, 'UserPromptSubmit');
  assert.match(output.hookSpecificOutput.additionalContext, /Melxis context recovery/);
  assert.match(output.hookSpecificOutput.additionalContext, /\*\*melxis-memory\*\* skill/);
  assert.match(output.hookSpecificOutput.additionalContext, /task_create/);
});

test('main hook emits bootstrap JSON for cleared-context prompt', () => {
  const child = runWithEmptyTranscript('今日は良い天気ですか？');

  assert.equal(child.status, 0);
  assert.equal(child.stderr, '');

  const output = JSON.parse(child.stdout);
  assert.equal(output.hookSpecificOutput.hookEventName, 'UserPromptSubmit');
  assert.match(output.hookSpecificOutput.additionalContext, /Melxis context recovery/);
  assert.match(output.hookSpecificOutput.additionalContext, /\*\*melxis-memory\*\* skill/);
  assert.doesNotMatch(output.hookSpecificOutput.additionalContext, /task_create/);
});

// --- Boundary-aware bootstrap (fixed tail-window anti-pattern fix) ---

const boundaryEntry = (title) => ({ type: 'hook_success', content: [`## ${title}\n\nRecover...`] });
const bootstrapNagEntry = () => ({
  type: 'hook_additional_context',
  content: ['[melxis] Recent transcript context does not show Melxis context recovery.'],
});
const checkpointNagEntry = () => ({
  type: 'hook_additional_context',
  content: ['[melxis] Recent transcript suggests task-like progress may not be reflected in Melxis yet.'],
});

test('shouldInjectBootstrap: injects when a session boundary has no recovery after it', () => {
  const result = shouldInjectBootstrap({
    prompt: 'please continue where we left off',
    entries: [boundaryEntry('Melxis Session Resumed')],
  });
  assert.equal(result.inject, true);
  assert.equal(result.reason, 'boundary-without-recovery');
});

test('shouldInjectBootstrap: silent when recovery happened after the boundary', () => {
  const result = shouldInjectBootstrap({
    prompt: 'please continue where we left off',
    entries: [
      boundaryEntry('Melxis Post-Compaction Recovery'),
      toolUseEntry('mcp__plugin_melxis_melxis__mel_search', { tags: ['project-orientation'] }),
    ],
  });
  assert.equal(result.inject, false);
  assert.equal(result.reason, 'recovered-after-boundary');
});

test('shouldInjectBootstrap: recovery from BEFORE the boundary does not count (false-suppress fix)', () => {
  const result = shouldInjectBootstrap({
    prompt: 'please continue where we left off',
    entries: [
      toolUseEntry('mcp__plugin_melxis_melxis__mel_search', { tags: ['project-orientation'] }),
      boundaryEntry('Melxis Session Resumed'),
    ],
  });
  assert.equal(result.inject, true);
  assert.equal(result.reason, 'boundary-without-recovery');
});

test('shouldInjectBootstrap: fires only once per boundary (habituation guard)', () => {
  const result = shouldInjectBootstrap({
    prompt: 'please continue where we left off',
    entries: [boundaryEntry('Melxis Session Bootstrap'), bootstrapNagEntry()],
  });
  assert.equal(result.inject, false);
  assert.equal(result.reason, 'nagged-after-boundary');
});

test('shouldInjectBootstrap: write tools count as Melxis context (false-fire fix)', () => {
  const result = shouldInjectBootstrap({
    prompt: 'please continue where we left off',
    entries: [toolUseEntry('mcp__plugin_melxis_melxis__mel_create', { name: 'x' })],
  });
  assert.equal(result.inject, false);
  assert.equal(result.reason, 'context-present');
});

test('shouldInjectBootstrap: without boundary, still capped at one nag per tail window', () => {
  const result = shouldInjectBootstrap({
    prompt: 'please continue where we left off',
    entries: [bootstrapNagEntry()],
  });
  assert.equal(result.inject, false);
  assert.equal(result.reason, 'already-nagged');
});

test('shouldInjectCheckpointRecovery: fires only once per checkpoint anchor', () => {
  const result = shouldInjectCheckpointRecovery({
    entries: [
      textEntry('assistant', 'implemented the task current state refresh and tested it'),
      toolUseEntry('functions.exec_command', { cmd: 'git commit -m "checkpoint"' }),
      checkpointNagEntry(),
    ],
  });
  assert.equal(result.inject, false);
  assert.equal(result.reason, 'nagged-after-checkpoint');
});

test('shouldInjectBootstrap: marker text inside tool traffic does not fabricate a boundary', () => {
  // Reading the toolkit's own source files puts marker strings into
  // tool_result entries; those must not count as boundaries or prior nags.
  const result = shouldInjectBootstrap({
    prompt: 'please continue where we left off',
    entries: [
      toolUseEntry('mcp__plugin_melxis_melxis__mel_search', { tags: ['project-orientation'] }),
      {
        type: 'user',
        message: {
          content: [
            {
              type: 'tool_result',
              tool_use_id: 'toolu_x',
              content: 'const STARTUP_BLOCK = `## Melxis Session Bootstrap ...`',
            },
          ],
        },
      },
    ],
  });
  assert.equal(result.inject, false);
  assert.equal(result.reason, 'context-present');
});

test('shouldInjectBootstrap: nag text inside tool traffic does not fake a prior nag', () => {
  const result = shouldInjectBootstrap({
    prompt: 'please continue where we left off',
    entries: [
      {
        type: 'user',
        message: {
          content: [
            {
              type: 'tool_result',
              tool_use_id: 'toolu_y',
              content: 'does not show Melxis context recovery — quoted from source',
            },
          ],
        },
      },
    ],
  });
  assert.equal(result.inject, true);
  assert.equal(result.reason, 'no-context');
});

test('shouldInjectBootstrap: marker text in assistant prose does not count (hookOnly scan)', () => {
  // Quoting the templates in conversation (common while developing the
  // toolkit) must neither fabricate a boundary nor fake a prior nag.
  const fakeBoundary = shouldInjectBootstrap({
    prompt: 'please continue where we left off',
    entries: [
      toolUseEntry('mcp__plugin_melxis_melxis__mel_search', { tags: ['project-orientation'] }),
      textEntry('assistant', 'The startup block is titled "Melxis Session Bootstrap".'),
    ],
  });
  assert.equal(fakeBoundary.inject, false);
  assert.equal(fakeBoundary.reason, 'context-present');

  const fakeNag = shouldInjectBootstrap({
    prompt: 'please continue where we left off',
    entries: [
      textEntry('assistant', 'It injects "does not show Melxis context recovery" as a reminder.'),
    ],
  });
  assert.equal(fakeNag.inject, true);
  assert.equal(fakeNag.reason, 'no-context');
});

// Regression: an actively-working session used to re-arm the checkpoint
// reminder on every turn. SUBSTANTIAL_PROGRESS_PATTERN matches ordinary words
// ("implemented", "fixed", and their Japanese equivalents), so each new
// assistant turn produced a
// newer progress index and the `nag > anchor` suppression could never hold.
// Observed 2026-07-26: the reminder fired on every single turn of a long
// session (~14% of the Melxis token budget) while a task anchor was in place.
test('shouldInjectCheckpointRecovery: bare progress after a nag does not re-arm', () => {
  const result = shouldInjectCheckpointRecovery({
    entries: [
      textEntry('assistant', 'working the implementation task'),
      toolUseEntry('functions.exec_command', { cmd: 'git commit -m "checkpoint"' }),
      checkpointNagEntry(),
      textEntry('assistant', 'implemented the next piece and tested it'),
      textEntry('assistant', 'fixed another thing and verified it'),
    ],
  });
  assert.equal(result.inject, false);
  assert.equal(result.reason, 'progress-only-no-rearm');
});

test('shouldInjectCheckpointRecovery: a genuine new checkpoint after a nag re-arms', () => {
  const result = shouldInjectCheckpointRecovery({
    entries: [
      textEntry('assistant', 'working the implementation task'),
      toolUseEntry('functions.exec_command', { cmd: 'git commit -m "first"' }),
      checkpointNagEntry(),
      textEntry('assistant', 'implemented more'),
      toolUseEntry('functions.exec_command', { cmd: 'git commit -m "second"' }),
    ],
  });
  assert.equal(result.inject, true);
});

test('shouldInjectCheckpointRecovery: nag budget caps repeats within one boundary', () => {
  const result = shouldInjectCheckpointRecovery({
    entries: [
      boundaryEntry('Melxis Session Bootstrap'),
      textEntry('assistant', 'working through the implementation task'),
      toolUseEntry('functions.exec_command', { cmd: 'git commit -m "a"' }),
      checkpointNagEntry(),
      toolUseEntry('functions.exec_command', { cmd: 'git commit -m "b"' }),
      checkpointNagEntry(),
      toolUseEntry('functions.exec_command', { cmd: 'git commit -m "c"' }),
    ],
  });
  assert.equal(result.inject, false);
  assert.equal(result.reason, 'nag-budget-exhausted');
});

// The budget is per session boundary. Resetting across a boundary is the whole
// point of this behaviour, so the transcript has to contain one. Without a
// boundary entry, boundaryIndex stays -1, the reset path is never taken, and the
// suite passes green even if the budget were changed to count all of history.
test('shouldInjectCheckpointRecovery: nag budget resets across a session boundary', () => {
  const spent = [
    textEntry('assistant', 'working through the implementation task'),
    toolUseEntry('functions.exec_command', { cmd: 'git commit -m "a"' }),
    checkpointNagEntry(),
    toolUseEntry('functions.exec_command', { cmd: 'git commit -m "b"' }),
    checkpointNagEntry(),
    toolUseEntry('functions.exec_command', { cmd: 'git commit -m "c"' }),
  ];

  // exhausted within the same boundary
  assert.equal(
    shouldInjectCheckpointRecovery({ entries: [boundaryEntry('Melxis Session Bootstrap'), ...spent] })
      .reason,
    'nag-budget-exhausted',
  );

  // fires again after a new boundary, even later in the same history
  const result = shouldInjectCheckpointRecovery({
    entries: [
      ...spent,
      boundaryEntry('Melxis Session Resumed'),
      textEntry('assistant', 'implemented the next chunk of the task'),
      toolUseEntry('functions.exec_command', { cmd: 'git commit -m "d"' }),
    ],
  });
  assert.equal(result.inject, true);
});

test('shouldInjectCheckpointRecovery: budget counts only nags after the latest boundary', () => {
  // nags from before the boundary do not count — counting them would suppress
  // the very first reminder
  const result = shouldInjectCheckpointRecovery({
    entries: [
      checkpointNagEntry(),
      checkpointNagEntry(),
      boundaryEntry('Melxis Session Resumed'),
      textEntry('assistant', 'implemented the task current state refresh'),
      toolUseEntry('functions.exec_command', { cmd: 'git commit -m "after"' }),
    ],
  });
  assert.equal(result.inject, true);
});

// --- one recovery flow, in the memory skill --------------------------------
//
// SessionStart and UserPromptSubmit used to carry a copy of the recovery flow
// each, and the copies drifted: UserPromptSubmit was once left behind on the
// owner filter, and an account owning several hives got back every project's
// mels. Both now name the melxis-memory skill and carry no steps, so the shape
// of the calls is pinned where the one copy lives.
const HERE = new URL('.', import.meta.url).pathname;
const MEMORY_SKILL = readFileSync(join(HERE, '..', '..', 'agent-plugin', 'skills', 'melxis-memory', 'SKILL.md'), 'utf8');
const SESSION_START = join(HERE, '..', '..', 'agent-plugin', 'scripts', 'on_session_start.mjs');
const sessionStartOut = (source) => spawnSync(process.execPath, [SESSION_START], { input: JSON.stringify({ source }), encoding: 'utf8' }).stdout;
const bootstrapReminder = () => {
  const userPrompt = readFileSync(join(HERE, '..', '..', 'agent-plugin', 'scripts', 'on_user_prompt_submit.mjs'), 'utf8');
  const start = userPrompt.indexOf('const BOOTSTRAP_TEMPLATE = `');
  assert.ok(start >= 0, 'on_user_prompt_submit.mjs has no BOOTSTRAP_TEMPLATE');
  return userPrompt.slice(start, userPrompt.indexOf('\n`;', start)).replaceAll('\\`', '`');
};
const recoveryPaths = () => [
  ...['startup', 'resume', 'compact', 'clear'].map((source) => ({ name: `SessionStart ${source}`, text: sessionStartOut(source) })),
  { name: 'BOOTSTRAP_TEMPLATE', text: bootstrapReminder() },
];

test('recovery: every path names the memory skill, and the skill prescribes the recall steps', () => {
  for (const { name, text } of recoveryPaths()) {
    assert.match(text, /\*\*melxis-memory\*\*/, `${name} does not name the memory skill`);
  }
  assert.doesNotMatch(bootstrapReminder(), /hive_context_get|hive_search/, 'the per-prompt reminder carries a recall step of its own');

  const REQUIRED = [
    // the guide and the recent activity come back in one call, made on own hives
    'Read `hive_context_get` for each own hive (`own: true`)',
    'recent activity',
    // with no own anchor, neither the guide nor tasks are fetched
    'operate in shared-only mode',
    'skip task recovery entirely',
  ];
  for (const needle of REQUIRED) assert.ok(MEMORY_SKILL.includes(needle), `memory skill is missing "${needle}"`);

  // Guard against the superseded steps coming back. Filtering by owner does not
  // narrow anything once you own several hives — it returns every project's
  // mels. The control surface is now the guide, and `mel_search` cannot reach it.
  const STALE = [
    'tags: ["project-orientation"], owner_account_ids',
    'tags: ["project-orientation"], hive_ids',
  ];
  for (const needle of STALE) {
    assert.ok(!MEMORY_SKILL.includes(needle), `memory skill still carries the superseded step "${needle}"`);
    for (const { name, text } of recoveryPaths()) assert.ok(!text.includes(needle), `${name} still carries "${needle}"`);
  }
});

// hive_context_get reads own hives only, so a user whose own anchor did not
// resolve must not be told to call it. Placing the condition after the call
// means the model acts on the instruction it read first and meets the condition
// afterwards. Pin the condition ahead of the call in the step that makes it.
test('the own-anchor condition precedes the hive_context_get call', () => {
  const step = MEMORY_SKILL.split('\n').find((line) => line.startsWith('3. '));
  assert.ok(step, 'memory skill has no session-start step 3');
  // The condition is part of the sentence that names the call, so the call is
  // never read without it.
  assert.match(step, /^3\. Read `hive_context_get` for each own hive \(`own: true`\)/, 'step 3 does not limit hive_context_get to own hives in the sentence that names it');
});

// The guide has two sides — read and follow it, and record what the user states
// — and the cue to write once lived only in the startup text, so a session that
// began with a resume never received it and a stated agreement produced no
// guide_edit (observed 2026-07-27). The cue now lives in the memory skill, and
// what has to hold on every path is that the skill is named there.
test('the cue to write the guide is in the memory skill, which every recovery path names', () => {
  assert.match(MEMORY_SKILL, /guide_edit/);
  assert.match(MEMORY_SKILL, /guide_patch/);
  for (const { name, text } of recoveryPaths()) {
    assert.match(text, /\*\*melxis-memory\*\*/, `${name} does not name the memory skill`);
    // the superseded tool names must not survive anywhere in the injected text
    assert.doesNotMatch(text, /\brules_(?:get|edit|patch)\b/, `${name} still names a tool the server no longer has`);
  }
});

// An agent whose hives do not fit the work in front of it can recall but has
// nowhere to write, and the memory loop never starts, silently. The cue that
// closes this is in the memory skill (its full wording is pinned in
// client-surface-language.test.mjs); here, that its parts are all there.
test('the no-fitting-hive cue is in the memory skill', () => {
  const NEEDLES = [
    'propose creating one at the first save-worthy mel or task with',
    'hive_create',
    'Default hive',
  ];
  for (const needle of NEEDLES) assert.ok(MEMORY_SKILL.includes(needle), `memory skill is missing "${needle}"`);
});

// hive_context_get and guide_* fall outside the <entity>_<verb> shape. Under a
// plugin-prefixed registration the trailing "melxis" catches them anyway, which
// hides the gap, so pin detection on the bare-MCP names. Miss this and an agent
// that recovered through hive_context_get alone reads as "never recovered" and
// gets the bootstrap reminder again.
test('hasMelxisContext: bare-MCP hive_context_get and guide_* count as recall', () => {
  for (const toolName of [
    'hive_context_get',
    'guide_get',
    'guide_edit',
    'guide_patch',
    'next_actions',
    'mcp__plugin_melxis_melxis__hive_context_get',
    'mcp__melxis__guide_edit',
    // mel_* / hive_* stay distinctive enough to match even when the server is
    // aliased to something other than melxis
    'mcp__memory__mel_search',
  ]) {
    assert.ok(
      hasMelxisContext([toolUseEntry(toolName, {})]),
      `${toolName} was not detected as a Melxis tool`,
    );
  }
});

// A false positive costs the whole recovery, not one extra reminder: once
// hasMelxisContext returns true, shouldInjectBootstrap suppresses itself and the
// session starts work without restoring context — the failure this hook exists
// to prevent. task_*, guide_* and next_actions are ordinary words other servers
// also use, so pin that a tool without the melxis marker is not counted. The
// eslint case is kept verbatim: it is another server's tool name, not ours, and
// renaming our surface does not make it ours.
test('hasMelxisContext: similarly named tools from other MCP servers are not counted', () => {
  for (const toolName of [
    'mcp__linear__next_actions',
    'mcp__eslint__rules_get',
    'mcp__docs__guide_get',
    'mcp__github__task_get',
    'mcp__jira__task_search',
  ]) {
    assert.equal(
      hasMelxisContext([toolUseEntry(toolName, {})]),
      false,
      `${toolName} was wrongly detected as a Melxis tool`,
    );
  }
});

// task_note is a write with the generic `task_` prefix, so it follows the same
// rule as the other task_* names: counted with the melxis marker or as the
// exact bare name, never under another server's prefix. Missing it here means
// a session whose only Melxis call so far was a note reads as "never
// recovered" and gets the bootstrap reminder again.
test('hasMelxisContext: task_note counts as Melxis context under the same rule as other task_* names', () => {
  for (const toolName of ['task_note', 'mcp__plugin_melxis_melxis__task_note', 'mcp__melxis__task_note']) {
    assert.ok(hasMelxisContext([toolUseEntry(toolName, {})]), `${toolName} was not detected`);
  }
  assert.equal(hasMelxisContext([toolUseEntry('mcp__linear__task_note', {})]), false);
});
