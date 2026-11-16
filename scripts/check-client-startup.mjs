#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readSurface } from './lib/release-surface.mjs';
import { PROMPT, WRITE_TOOLS, parseJsonLines, judgeClaude, judgeCopilot, judgeCodex, overallStatus } from './lib/client-startup.mjs';

// Starts each client once, headless, with the plugin it has installed, and
// reports whether the plugin, the skills, the session-start text and a Melxis
// tool call all arrived.
//
//   node scripts/check-client-startup.mjs [--client claude|copilot|codex]... [--same-tree] [--out <dir>] [--json]
//
// --client     run only the named clients; all three when omitted
// --same-tree  also fail when a client's session-start text differs from this
//              tree's, i.e. when the client runs another version than the one
//              checked out here
// --out        keep the raw outputs in this directory
//
// Each run is a real session on the signed-in account: it uses that account's
// allowance (Claude Code about $0.01–0.05 on the small model, Copilot one
// premium request, Codex on the order of 100k mostly-cached input tokens) and
// makes one read-only Melxis call. It cannot run in CI.
//
// Exit status: 0 every client passed, 1 a check failed, 2 a client could not
// be checked. A client that could not be checked is never reported as passed.

const ROOT = new URL('../', import.meta.url).pathname;
const CLIENTS = ['claude', 'copilot', 'codex'];

function parseArgs(argv) {
  const options = { clients: [], sameTree: false, json: false, out: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--same-tree') options.sameTree = true;
    else if (arg === '--json') options.json = true;
    else if (arg === '--client' || arg === '--out') {
      const value = argv[i + 1];
      if (value === undefined) throw new Error(`${arg} needs a value`);
      if (arg === '--out') options.out = value;
      else if (!CLIENTS.includes(value)) throw new Error(`unknown client: ${value}`);
      else options.clients.push(value);
      i += 1;
    } else throw new Error(`unknown argument: ${arg}`);
  }
  if (!options.clients.length) options.clients = CLIENTS;
  return options;
}

function sessionStartText(script, args) {
  const run = spawnSync(process.execPath, [script, ...args], {
    input: JSON.stringify({ source: 'startup' }),
    env: { ...process.env, MELXIS_WRITE_POLICY: 'auto' },
    encoding: 'utf8',
  });
  if (run.status !== 0) throw new Error(`on_session_start.mjs ${args.join(' ')} exited with ${run.status}`);
  return run.stdout;
}

function expectedFromTree() {
  const surface = readSurface(ROOT);
  const manifest = surface.manifests[0];
  const server = surface.mcpServers[0];
  if (!manifest?.name || !server?.name || !surface.skills.length) throw new Error('this tree has no plugin manifest, MCP server or skills to expect');
  const script = join(ROOT, 'agent-plugin/scripts/on_session_start.mjs');
  return {
    pluginName: manifest.name,
    serverName: server.name,
    skillFolders: surface.skills.map((s) => s.folder),
    skillNames: surface.skills.map((s) => s.name),
    hookText: {
      default: sessionStartText(script, []),
      copilot: JSON.parse(sessionStartText(script, ['--client=copilot'])).additionalContext,
    },
  };
}

function run(command, args, dir, name, cwd = ROOT) {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8', input: '', maxBuffer: 256 * 1024 * 1024, timeout: 10 * 60 * 1000 });
  writeFileSync(join(dir, `${name}.out.jsonl`), result.stdout ?? '');
  writeFileSync(join(dir, `${name}.err.txt`), result.stderr ?? '');
  if (result.error) throw new Error(`${command} did not run: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`${command} exited with ${result.status}: ${(result.stderr ?? '').trim().split('\n').pop()}`);
  return parseJsonLines(result.stdout);
}

const runners = {
  claude(expected, dir) {
    // Without a permission prompt to answer, Claude Code refuses every MCP
    // tool that is not allowed by name, so naming the one read is also what
    // keeps the write tools out of reach. The server is reachable under the
    // plugin's name or, where the same endpoint is also connected as a
    // claude.ai connector, under the connector's.
    //
    // The session starts in an empty directory, not in this repository: here
    // Claude Code reads the root `.mcp.json` as a project server, which takes
    // precedence over the plugin's and has no sign-in of its own, so the run
    // would report a missing tool that no user of the plugin is missing.
    const allowed = [`mcp__plugin_${expected.pluginName}_${expected.serverName}__hive_search`, 'mcp__claude_ai_Melxis__hive_search'];
    const cwd = join(dir, 'claude-cwd');
    mkdirSync(cwd, { recursive: true });
    const events = run('claude', ['-p', PROMPT, '--output-format', 'stream-json', '--verbose', '--include-hook-events',
      '--max-turns', '6', '--model', 'haiku', '--allowedTools', ...allowed], dir, 'claude', cwd);
    return judgeClaude(events, expected);
  },
  copilot(expected, dir) {
    const logs = join(dir, 'copilot-logs');
    const deny = WRITE_TOOLS.map((tool) => `--deny-tool=${expected.serverName}(${tool})`);
    const events = run('copilot', ['-C', ROOT, '-p', PROMPT, '--allow-all-tools', '--deny-tool=write', '--deny-tool=shell', ...deny,
      '--no-ask-user', '--output-format', 'json', '--log-level', 'debug', '--log-dir', logs], dir, 'copilot');
    const logText = readdirSync(logs).map((file) => readFileSync(join(logs, file), 'utf8')).join('\n');
    return judgeCopilot(events, logText, expected);
  },
  codex(expected, dir) {
    // The write tools are not refused by name here: the only setting that does
    // it (`mcp_servers.<name>.disabled_tools`) needs the server defined on the
    // command line, and that definition would answer in place of the plugin's
    // own, hiding exactly the failure this check looks for. The read-only
    // sandbox does not cover MCP calls, so the prompt is what keeps this run
    // to one read.
    const events = run('codex', ['exec', '--json', '--ephemeral', '-s', 'read-only', '-C', ROOT, PROMPT], dir, 'codex');
    return judgeCodex(events, expected);
  },
};

function main() {
  const options = parseArgs(process.argv.slice(2));
  const expected = expectedFromTree();
  const dir = options.out ?? mkdtempSync(join(tmpdir(), 'melxis-client-startup-'));
  mkdirSync(dir, { recursive: true });

  const results = [];
  for (const client of options.clients) {
    try {
      const { checks, usage } = runners[client](expected, dir);
      if (options.sameTree) {
        const hook = checks.find((c) => c.name === 'hook');
        if (hook.status === 'pass' && hook.sameTree === false) hook.status = 'fail';
        if (hook.status === 'pass' && hook.sameTree === undefined) {
          hook.status = 'fail';
          hook.detail += '; this client does not print the text, so --same-tree cannot be confirmed';
        }
      }
      results.push({ client, status: checks.every((c) => c.status === 'pass') ? 'pass' : 'fail', checks, usage });
    } catch (error) {
      results.push({ client, status: 'unchecked', reason: error.message, checks: [] });
    }
  }

  const status = overallStatus(results);
  if (options.json) {
    console.log(JSON.stringify({ status, outputs: dir, results }, null, 2));
  } else {
    for (const result of results) {
      console.log(`${result.client}: ${result.status.toUpperCase()}${result.reason ? ` — ${result.reason}` : ''}${result.usage ? ` (${result.usage})` : ''}`);
      for (const c of result.checks) console.log(`  ${c.status === 'pass' ? 'ok  ' : 'FAIL'} ${c.name}: ${c.detail}`);
    }
    console.log(`\nRaw outputs: ${dir}`);
  }
  return status === 'pass' ? 0 : status === 'fail' ? 1 : 2;
}

try {
  process.exitCode = main();
} catch (error) {
  console.error(`Could not check the clients: ${error.message}`);
  process.exitCode = 2;
}
