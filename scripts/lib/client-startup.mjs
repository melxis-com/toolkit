// Judges one headless session per client: did the plugin load, did the
// session-start text arrive, are the skills there, and does a Melxis tool call
// go through. Registration is not evidence — a client can list the server as
// enabled while its sign-in has expired and no tool is reachable (Codex CLI
// 0.167.0, 2026-11-16) — so the tool check needs a call that came back.
//
// Each judge takes the events a client printed and returns checks with a
// status of `pass` or `fail`. Where a client prints the fact itself (a plugin
// list, a hook's output, a tool call) the check reads that. Only where it
// prints nothing is the model's own two-line answer used, and the check says
// so in its detail.

export const PROMPT = [
  'Call the Melxis `hive_search` tool once with no arguments; find it with tool search if it is not listed.',
  'Call no other tool and write nothing.',
  'Then answer in exactly two lines:',
  'SKILLS: <comma-separated names of every skill available to you whose name contains melxis, or none>',
  'HOOK: <the first line of the Melxis session-start context you were given, or none>',
].join('\n');

// Every Melxis tool that changes something. The run asks for one read, and
// these are refused on top of that where the client can refuse by name.
export const WRITE_TOOLS = [
  'mel_create', 'mel_update', 'mel_patch', 'mel_delete', 'mel_link_create', 'mel_link_delete',
  'task_create', 'task_update', 'task_patch', 'task_note', 'task_delete',
  'hive_create', 'hive_update', 'guide_edit', 'guide_patch',
];

export function parseJsonLines(text) {
  const events = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try {
      events.push(JSON.parse(line));
    } catch {
      // Clients interleave plain log lines with their JSON output.
    }
  }
  return events;
}

const check = (name, ok, detail) => ({ name, status: ok ? 'pass' : 'fail', detail });
const firstLine = (text) => (text ?? '').split('\n')[0].trim();

function answerLine(text, label) {
  const match = new RegExp(`^${label}:\\s*(.*)$`, 'm').exec(text ?? '');
  return match ? match[1].trim() : null;
}

function reportedSkills(answer, expected) {
  const line = answerLine(answer, 'SKILLS');
  const missing = expected.skillNames.filter((name) => !(line ?? '').includes(name));
  return check('skills', line !== null && missing.length === 0,
    line === null ? 'the model gave no SKILLS line' : missing.length ? `missing ${missing.join(', ')} in the model's list: ${line}` : `the model lists ${expected.skillNames.join(', ')}`);
}

function hookCheck(text, expectedText, source) {
  if (text == null) return check('hook', false, 'no session-start text from the plugin was found');
  if (firstLine(text) !== firstLine(expectedText)) {
    return check('hook', false, `session-start text begins "${firstLine(text)}", expected "${firstLine(expectedText)}"`);
  }
  const same = text.trim() === expectedText.trim();
  return { ...check('hook', true, `${source}; ${same ? 'identical to this tree' : 'differs from this tree — the client runs another version'}`), sameTree: same };
}

export function judgeClaude(events, expected) {
  const init = events.find((e) => e.type === 'system' && e.subtype === 'init');
  if (!init) throw new Error('no init event in the Claude Code output');
  const checks = [];

  const plugin = (init.plugins ?? []).find((p) => p.name === expected.pluginName);
  checks.push(check('plugin', Boolean(plugin), plugin ? `${plugin.source} ${plugin.version}` : `no plugin named ${expected.pluginName} was loaded`));

  const wanted = expected.skillFolders.map((folder) => `${expected.pluginName}:${folder}`);
  const missing = wanted.filter((name) => !(init.skills ?? []).includes(name));
  checks.push(check('skills', missing.length === 0, missing.length ? `missing ${missing.join(', ')}` : wanted.join(', ')));

  const hook = events.find((e) => e.subtype === 'hook_response' && e.hook_event === 'SessionStart'
    && firstLine(e.output) === firstLine(expected.hookText.default));
  checks.push(hookCheck(hook ? hook.output : null, expected.hookText.default, 'printed by the SessionStart hook'));

  const calls = new Map();
  const errors = new Map();
  for (const event of events) {
    for (const block of event.message?.content ?? []) {
      if (block.type === 'tool_use' && /melxis.*__hive_search$/i.test(block.name)) calls.set(block.id, block.name);
      if (block.type === 'tool_result') errors.set(block.tool_use_id, Boolean(block.is_error));
    }
  }
  const done = [...calls].find(([id]) => errors.get(id) === false);
  checks.push(check('tools', Boolean(done), done ? `${done[1]} returned` : calls.size ? 'hive_search was called and failed' : 'no Melxis hive_search call was made'));

  const result = events.find((e) => e.type === 'result');
  return { checks, usage: result?.total_cost_usd != null ? `$${result.total_cost_usd.toFixed(4)}` : 'not reported' };
}

export function judgeCopilot(events, logText, expected) {
  if (!events.some((e) => e.type === 'session.start')) throw new Error('no session.start event in the Copilot output');
  const checks = [];

  const connected = events.find((e) => e.type === 'session.mcp_server_status_changed'
    && e.data?.serverName === expected.serverName && e.data?.status === 'connected');
  checks.push(check('plugin', connected?.data?.configSource === 'plugin',
    connected ? `MCP server ${expected.serverName} connected from ${connected.data.configSource}` : `MCP server ${expected.serverName} never connected`));

  const answer = events.filter((e) => e.type === 'assistant.message' && e.data?.content).pop()?.data.content;
  checks.push(reportedSkills(answer, expected));

  let hookText = null;
  for (const match of logText.matchAll(/\[hook stdout\] (\{.*\})\s*$/gm)) {
    try {
      const context = JSON.parse(match[1]).additionalContext;
      if (firstLine(context) === firstLine(expected.hookText.copilot)) hookText = context;
    } catch {
      // Another plugin's hook, or a line the logger cut short.
    }
  }
  checks.push(hookCheck(hookText, expected.hookText.copilot, 'printed by the sessionStart hook in the debug log'));

  const starts = events.filter((e) => e.type === 'tool.execution_start'
    && e.data?.mcpServerName === expected.serverName && e.data?.mcpToolName === 'hive_search');
  const done = starts.find((s) => events.some((e) => e.type === 'tool.execution_complete'
    && e.data?.toolCallId === s.data.toolCallId && e.data?.success === true));
  checks.push(check('tools', Boolean(done), done ? `${done.data.toolName} returned` : starts.length ? 'hive_search was called and failed' : 'no Melxis hive_search call was made'));

  const result = events.find((e) => e.type === 'result');
  return { checks, usage: result?.usage?.premiumRequests != null ? `${result.usage.premiumRequests} premium request(s)` : 'not reported' };
}

export function judgeCodex(events, expected) {
  if (!events.some((e) => e.type === 'turn.completed')) throw new Error('no turn.completed event in the Codex output');
  const items = events.filter((e) => e.type === 'item.completed').map((e) => e.item);
  const answer = items.filter((i) => i.type === 'agent_message').pop()?.text;
  const checks = [];

  // Codex prints neither the plugins it loaded nor its hooks' output, so the
  // skills and the hook text are read from the model's answer. A skill whose
  // name carries the plugin prefix stands in for "the plugin loaded".
  const skills = reportedSkills(answer, expected);
  checks.push({ ...skills, name: 'plugin', detail: `${skills.detail} (the model's own report)` });
  checks.push({ ...skills, detail: `${skills.detail} (the model's own report)` });

  const hookLine = answerLine(answer, 'HOOK');
  const wanted = firstLine(expected.hookText.default);
  checks.push(check('hook', hookLine !== null && hookLine.includes(wanted),
    hookLine === null ? 'the model gave no HOOK line' : `the model quotes "${hookLine}", expected "${wanted}" (the model's own report)`));

  const calls = items.filter((i) => i.type === 'mcp_tool_call' && i.server === expected.serverName && i.tool === 'hive_search');
  const done = calls.find((i) => i.status === 'completed' && !i.error && i.result);
  checks.push(check('tools', Boolean(done), done ? `${expected.serverName}.hive_search returned` : calls.length ? 'hive_search was called and failed' : 'no Melxis hive_search call was made'));

  const usage = events.find((e) => e.type === 'turn.completed')?.usage;
  return { checks, usage: usage ? `${usage.input_tokens} input tokens (${usage.cached_input_tokens} cached), ${usage.output_tokens} output` : 'not reported' };
}

// A run that could not be judged is `unchecked`, never `pass`: a missing CLI
// or an output format this script no longer understands says nothing about
// the plugin.
export function overallStatus(results) {
  if (results.some((r) => r.status === 'unchecked')) return 'unchecked';
  return results.every((r) => r.status === 'pass') ? 'pass' : 'fail';
}
