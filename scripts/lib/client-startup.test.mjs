import test from 'node:test';
import assert from 'node:assert/strict';
import { parseJsonLines, judgeClaude, judgeCopilot, judgeCodex, overallStatus, WRITE_TOOLS } from './client-startup.mjs';

// The event shapes below are cut down from real runs: Claude Code 2.x
// `stream-json`, Copilot CLI 1.0.112 `--output-format json` with its debug
// log, and Codex CLI 0.167.0 `exec --json` (2026-11-15 / 11-16).

const HOOK = '## Melxis Session Bootstrap\n\nbody';
const expected = {
  pluginName: 'melxis',
  serverName: 'melxis',
  skillFolders: ['memory', 'task'],
  skillNames: ['melxis-memory', 'melxis-task'],
  hookText: { default: HOOK, copilot: HOOK },
};
const statuses = (result) => Object.fromEntries(result.checks.map((c) => [c.name, c.status]));
const ANSWER = 'SKILLS: melxis:melxis-memory, melxis:melxis-task\nHOOK: ## Melxis Session Bootstrap';

function claudeEvents({ plugins = [{ name: 'melxis', source: 'melxis@market', version: '1.0.0' }], hookOutput = HOOK, isError = false, call = true } = {}) {
  return [
    { type: 'system', subtype: 'init', plugins, skills: ['melxis:memory', 'melxis:task'] },
    { type: 'system', subtype: 'hook_response', hook_event: 'SessionStart', output: '{}\n' },
    { type: 'system', subtype: 'hook_response', hook_event: 'SessionStart', output: hookOutput },
    ...(call ? [
      { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'mcp__plugin_melxis_melxis__hive_search' }] } },
      { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', is_error: isError }] } },
    ] : []),
    { type: 'result', total_cost_usd: 0.0123 },
  ];
}

test('Claude Code: everything arrived', () => {
  const result = judgeClaude(claudeEvents(), expected);
  assert.deepEqual(statuses(result), { plugin: 'pass', skills: 'pass', hook: 'pass', tools: 'pass' });
  assert.equal(result.checks.find((c) => c.name === 'hook').sameTree, true);
  assert.equal(result.usage, '$0.0123');
});

test('Claude Code: a missing plugin, a refused tool call and no call at all each fail their own check', () => {
  assert.equal(statuses(judgeClaude(claudeEvents({ plugins: [] }), expected)).plugin, 'fail');
  assert.equal(statuses(judgeClaude(claudeEvents({ isError: true }), expected)).tools, 'fail');
  assert.equal(statuses(judgeClaude(claudeEvents({ call: false }), expected)).tools, 'fail');
});

test('Claude Code: session-start text from another version passes and is marked as not this tree', () => {
  const hook = judgeClaude(claudeEvents({ hookOutput: '## Melxis Session Bootstrap\n\nolder body' }), expected).checks.find((c) => c.name === 'hook');
  assert.equal(hook.status, 'pass');
  assert.equal(hook.sameTree, false);
  assert.equal(statuses(judgeClaude(claudeEvents({ hookOutput: '' }), expected)).hook, 'fail');
});

function copilotEvents({ configSource = 'plugin', success = true, answer = ANSWER } = {}) {
  return [
    { type: 'session.start', data: {} },
    { type: 'session.mcp_server_status_changed', data: { serverName: 'melxis', status: 'needs-auth' } },
    { type: 'session.mcp_server_status_changed', data: { serverName: 'melxis', status: 'connected', configSource } },
    { type: 'tool.execution_start', data: { toolCallId: 'c1', toolName: 'melxis-hive_search', mcpServerName: 'melxis', mcpToolName: 'hive_search' } },
    { type: 'tool.execution_complete', data: { toolCallId: 'c1', success } },
    { type: 'assistant.message', data: { content: answer } },
    { type: 'result', usage: { premiumRequests: 1 } },
  ];
}
const copilotLog = `2026-11-15T09:54:45.910Z [DEBUG] [rust:hooks] [hook stdout] ${JSON.stringify({ additionalContext: HOOK })}\n`;

test('Copilot: everything arrived', () => {
  const result = judgeCopilot(copilotEvents(), copilotLog, expected);
  assert.deepEqual(statuses(result), { plugin: 'pass', skills: 'pass', hook: 'pass', tools: 'pass' });
  assert.equal(result.usage, '1 premium request(s)');
});

test('Copilot: a hook that printed nothing, a failed call and a server from elsewhere each fail', () => {
  assert.equal(statuses(judgeCopilot(copilotEvents(), 'no hook lines here', expected)).hook, 'fail');
  assert.equal(statuses(judgeCopilot(copilotEvents({ success: false }), copilotLog, expected)).tools, 'fail');
  assert.equal(statuses(judgeCopilot(copilotEvents({ configSource: 'user' }), copilotLog, expected)).plugin, 'fail');
  assert.equal(statuses(judgeCopilot(copilotEvents({ answer: 'SKILLS: melxis-memory\nHOOK: x' }), copilotLog, expected)).skills, 'fail');
});

function codexEvents({ status = 'completed', error = null, answer = ANSWER, call = true } = {}) {
  return [
    { type: 'thread.started' },
    ...(call ? [{ type: 'item.completed', item: { type: 'mcp_tool_call', server: 'melxis', tool: 'hive_search', result: error ? null : { content: [] }, error, status } }] : []),
    { type: 'item.completed', item: { type: 'agent_message', text: answer } },
    { type: 'turn.completed', usage: { input_tokens: 100, cached_input_tokens: 60, output_tokens: 5 } },
  ];
}

test('Codex: everything arrived', () => {
  const result = judgeCodex(codexEvents(), expected);
  assert.deepEqual(statuses(result), { plugin: 'pass', skills: 'pass', hook: 'pass', tools: 'pass' });
  assert.equal(result.usage, '100 input tokens (60 cached), 5 output');
});

// What an expired sign-in looked like on 2026-11-16: skills and hook text
// present, the server listed as enabled, and not one tool to call.
test('Codex: skills and hook text without a reachable tool fail the tools check only', () => {
  assert.deepEqual(statuses(judgeCodex(codexEvents({ call: false }), expected)), { plugin: 'pass', skills: 'pass', hook: 'pass', tools: 'fail' });
  assert.equal(statuses(judgeCodex(codexEvents({ status: 'failed', error: { message: 'auth' } }), expected)).tools, 'fail');
});

test('Codex: an answer without the two lines fails the checks that depend on it', () => {
  assert.deepEqual(statuses(judgeCodex(codexEvents({ answer: 'done' }), expected)), { plugin: 'fail', skills: 'fail', hook: 'fail', tools: 'pass' });
});

test('output a judge cannot recognise is an error, not a failed or passed check', () => {
  assert.throws(() => judgeClaude([], expected), /no init event/);
  assert.throws(() => judgeCopilot([], '', expected), /no session.start event/);
  assert.throws(() => judgeCodex([], expected), /no turn.completed event/);
});

test('one unchecked client makes the whole run unchecked', () => {
  assert.equal(overallStatus([{ status: 'pass' }, { status: 'pass' }]), 'pass');
  assert.equal(overallStatus([{ status: 'pass' }, { status: 'fail' }]), 'fail');
  assert.equal(overallStatus([{ status: 'fail' }, { status: 'unchecked' }]), 'unchecked');
});

test('plain log lines between JSON events are skipped', () => {
  assert.deepEqual(parseJsonLines('{"a":1}\nReading additional input from stdin...\n\n{"b":2}\n'), [{ a: 1 }, { b: 2 }]);
});

test('the refused write tools have no duplicates and cover each kind of write', () => {
  assert.equal(new Set(WRITE_TOOLS).size, WRITE_TOOLS.length);
  for (const tool of ['mel_create', 'mel_patch', 'task_note', 'guide_edit', 'hive_create']) assert.ok(WRITE_TOOLS.includes(tool), tool);
});
