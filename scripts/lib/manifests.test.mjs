import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { validatePackageSchema } from './validate-package-schema.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;

const read = (rel) => JSON.parse(readFileSync(join(ROOT, rel), 'utf8'));

const MANIFEST_NAMES = new Set(['plugin.json', 'marketplace.json']);

/**
 * Every plugin.json / marketplace.json the repo actually ships, asked of git
 * rather than of the filesystem.
 *
 * What a release ships is what git tracks. A plain directory walk answers a
 * different question — everything sitting in the checkout — and a checkout also
 * holds ignored local state: a dogfood install or a scratch worktree under
 * `.claude/` carries its own copy of these manifests, and the walk would report
 * them as uncovered clients. That failure says nothing about the release and
 * cannot be fixed by editing the repo. An untracked manifest is invisible here
 * for the same reason it is invisible to a release: it is not part of the repo
 * until it is committed. Same source of truth as the comment-language check.
 */
function findManifests() {
  return execFileSync('git', ['ls-files', '--', '*.json'], { cwd: ROOT, encoding: 'utf8' })
    .split('\n')
    .filter((path) => path && MANIFEST_NAMES.has(basename(path)));
}

// The version lives in several manifests because each client reads its own
// file. Nothing at runtime reconciles them: a release that misses
// one ships a plugin whose advertised version disagrees with the
// one the marketplace hands out, and the mismatch is invisible until someone
// installs it. The release skill bumps them all; this test is what makes a
// missed one fail loudly instead of silently.
//
// Keep this list equal to the manifests that actually exist. A checker that
// names files the repo does not have reports "no violations" for the ones it
// cannot read, which is the failure mode this test exists to remove.
const VERSIONED = [
  { path: '.claude-plugin/plugin.json', version: (m) => m.version },
  { path: '.codex-plugin/plugin.json', version: (m) => m.version },
  { path: '.claude-plugin/marketplace.json', version: (m) => m.plugins[0].version },
  { path: '.agents/plugins/marketplace.json', version: (m) => m.plugins[0].version },
  { path: '.github/plugin/marketplace.json', version: (m) => m.plugins[0].version },
  { path: 'agent-plugin/plugin.json', version: (m) => m.version },
];

// .mcp.json is not a manifest, but it carries the version too: it sends it as
// the X-Melxis-Plugin header so the server can tell which plugin version a
// request came from. A release that bumps the manifests and forgets this file
// would report every new install as the old version.
test('manifests: the MCP config header carries the plugin version', () => {
  for (const rel of ['.mcp.json', 'agent-plugin/mcp.json']) {
    const header = read(rel).mcpServers.melxis.headers?.['X-Melxis-Plugin'];
    assert.equal(header, read('.claude-plugin/plugin.json').version, `${rel} X-Melxis-Plugin disagrees with the plugin version`);
  }
});

// A hand-written list is exactly what went stale before: the release checklist
// named two files the repo does not have and omitted .agents/plugins/
// marketplace.json, which then sat a release behind while every check reported
// agreement. Discover the manifests from the repo and fail when one is not
// covered, so adding a client cannot silently escape the version check.
test('manifests: every manifest the repo tracks is covered by the version check', () => {
  const tracked = findManifests().sort();
  const covered = new Set(VERSIONED.map((v) => v.path));
  const uncovered = tracked.filter((p) => !covered.has(p));

  assert.deepEqual(
    uncovered,
    [],
    `manifest(s) not covered by VERSIONED — add them or the version check silently skips them:\n${uncovered.map((p) => `  ${p}`).join('\n')}`,
  );

  // The reverse direction: a listed file that no longer exists reads as "no
  // violation" for that entry.
  const missing = VERSIONED.map((v) => v.path).filter((p) => !tracked.includes(p));
  assert.deepEqual(missing, [], `VERSIONED lists file(s) the repo does not have: ${missing}`);
});

test('manifests: every versioned manifest agrees on one version', () => {
  const found = VERSIONED.map(({ path, version }) => ({ path, value: version(read(path)) }));

  for (const { path, value } of found) {
    assert.ok(value, `${path} carries no version`);
  }

  const distinct = new Set(found.map((f) => f.value));
  assert.equal(
    distinct.size,
    1,
    `version drift across manifests:\n${found.map((f) => `  ${f.path}: ${f.value}`).join('\n')}`,
  );
});

test('manifests: the plugin name is stable across every manifest', () => {
  // Both the released plugin and a local dogfood install declare this name,
  // and the host derives the MCP tool prefix from it — two installs sharing a
  // name collide. The marketplace entry has to agree too: renaming only there
  // ships a plugin whose marketplace id differs from the name the host reads
  // out of the installed manifest, and nothing else in the repo would notice.
  const names = [
    ['.claude-plugin/plugin.json', read('.claude-plugin/plugin.json').name],
    ['.codex-plugin/plugin.json', read('.codex-plugin/plugin.json').name],
    ['.claude-plugin/marketplace.json', read('.claude-plugin/marketplace.json').plugins[0].name],
    ['.agents/plugins/marketplace.json', read('.agents/plugins/marketplace.json').plugins[0].name],
    ['.github/plugin/marketplace.json', read('.github/plugin/marketplace.json').plugins[0].name],
    ['agent-plugin/plugin.json', read('agent-plugin/plugin.json').name],
  ];

  const distinct = new Set(names.map(([, n]) => n));
  assert.equal(
    distinct.size,
    1,
    `plugin name drift across manifests:\n${names.map(([p, n]) => `  ${p}: ${n}`).join('\n')}`,
  );
});

test('manifests: hooks reference scripts that exist, via the plugin root', () => {
  const hooks = readFileSync(join(ROOT, 'hooks/hooks.json'), 'utf8');
  // Every script path under the plugin root, wherever it points: a path left
  // behind in the pre-agent-plugin layout has to be found here to fail.
  const referenced = [...hooks.matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/([A-Za-z0-9_.\/-]+\.(?:mjs|sh))/g)].map((m) => m[1]);

  assert.ok(referenced.length > 0, 'hooks.json references no scripts');
  for (const rel of referenced) assert.match(rel, /^agent-plugin\/scripts\//, `${rel} is outside agent-plugin/scripts/`);

  for (const rel of new Set(referenced)) {
    // readFileSync throws with the path in the message, which is the useful
    // failure here — a renamed script otherwise fails at hook time, silently.
    readFileSync(join(ROOT, rel), 'utf8');
  }

  // Paths must stay relocatable: the plugin is installed into a version-keyed
  // cache directory, so an absolute path baked into hooks.json points at
  // whatever tree happened to be current when it was written.
  assert.match(hooks, /\$\{CLAUDE_PLUGIN_ROOT\}/);
  assert.doesNotMatch(hooks, /"[^"]*\/Users\//);
});

// agent-plugin/ is the directory clients that read the Agent Plugins format
// install on its own (GitHub Copilot through a marketplace entry that points
// at this path). It sits in a subdirectory on purpose: Codex prefers a
// root-level Agent Plugins manifest over .codex-plugin/ and runs no hooks in
// that format, so a manifest at the repository root would switch the Codex
// hooks off without a word.
test('agent-plugin: no Agent Plugins manifest sits at the repository root', () => {
  // Asked of the filesystem, not of git: Codex reads whatever sits in the
  // checkout, tracked or not.
  for (const name of ['plugin.json', 'mcp.json']) {
    assert.ok(!existsSync(join(ROOT, name)), `a root ${name} takes Codex off the .codex-plugin manifest and its hooks`);
  }
});

// GitHub Copilot looks for a marketplace file in .github/plugin/ before
// .claude-plugin/, so this file is what sends a Copilot user who adds the
// repository as a marketplace to agent-plugin/ instead of the Claude manifest,
// whose hooks Copilot runs but whose plain-text output it drops.
test('agent-plugin: the Copilot marketplace entry installs agent-plugin/', () => {
  assert.equal(read('.github/plugin/marketplace.json').plugins[0].source, './agent-plugin');
  assert.equal(read('.github/plugin/marketplace.json').name, read('.claude-plugin/marketplace.json').name);
});

test('agent-plugin: plugin.json and mcp.json satisfy the Agent Plugins 1.0.0 schemas', () => {
  for (const [rel, schema] of [['agent-plugin/plugin.json', 'plugin'], ['agent-plugin/mcp.json', 'mcp']]) {
    validatePackageSchema(read(rel), read(`scripts/lib/fixtures/agent-plugins-1.0.0-${schema}.schema.json`), rel);
  }
});

test('agent-plugin: the MCP server is the one the other clients connect to', () => {
  assert.equal(read('agent-plugin/mcp.json').mcpServers.melxis.url, read('.mcp.json').mcpServers.melxis.url);
});

test('agent-plugin: identity fields match the Claude manifest', () => {
  const claude = read('.claude-plugin/plugin.json');
  const portable = read('agent-plugin/plugin.json');
  for (const key of ['name', 'description', 'author', 'homepage', 'repository', 'license', 'keywords']) {
    assert.deepEqual(portable[key], claude[key], `agent-plugin/plugin.json ${key} drifted from .claude-plugin/plugin.json`);
  }
});

// The directory is installed without the rest of the repository, so it carries
// its own copy of the license texts. They are copies of the root files, and
// this is what keeps them from drifting.
test('agent-plugin: LICENSE, NOTICE and TRADEMARK.md are the root files', () => {
  // NOTICE points at TRADEMARK.md, and a Copilot install copies agent-plugin/
  // alone, so the file it points at travels with it.
  for (const name of ['LICENSE', 'NOTICE', 'TRADEMARK.md']) {
    assert.equal(readFileSync(join(ROOT, 'agent-plugin', name), 'utf8'), readFileSync(join(ROOT, name), 'utf8'), `agent-plugin/${name} differs from ${name}`);
  }
});

test('agent-plugin: the Copilot hook runs a script that exists, relative to the plugin root', () => {
  const hooks = read('agent-plugin/com.github.copilot/hooks/hooks.json');
  const entries = hooks.hooks.sessionStart;
  assert.ok(entries.length > 0, 'no sessionStart hook');
  for (const entry of entries) {
    for (const shell of ['bash', 'powershell']) {
      const referenced = [...entry[shell].matchAll(/scripts\/[A-Za-z0-9_.-]+/g)].map((m) => m[0]);
      assert.ok(referenced.length > 0, `${shell} command references no script`);
      for (const rel of new Set(referenced)) readFileSync(join(ROOT, 'agent-plugin', rel), 'utf8');
      assert.match(entry[shell], /--client=copilot/);
      assert.match(entry[shell], /COPILOT_PLUGIN_ROOT/);
      assert.doesNotMatch(entry[shell], /\/Users\//);
    }
  }
});

// With neither variable set there is no plugin root to run from. Falling back
// to the working directory would run whatever scripts/run-hook.sh the opened
// repository happens to contain, so the command ends without running anything.
test('agent-plugin: the Copilot hook never falls back to the working directory', () => {
  for (const entry of read('agent-plugin/com.github.copilot/hooks/hooks.json').hooks.sessionStart) {
    assert.doesNotMatch(entry.bash, /:-\.\}/);
    assert.doesNotMatch(entry.powershell, /else \{ '\.' \}/);
  }
});

// The checks above read the command as text. This one runs it, because a
// command can name the right script and still break on quoting or on the
// variable it reads the root from.
test('agent-plugin: the Copilot bash command runs and returns additionalContext', () => {
  const [entry] = read('agent-plugin/com.github.copilot/hooks/hooks.json').hooks.sessionStart;
  const root = join(ROOT, 'agent-plugin');
  const base = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/PLUGIN_ROOT$/.test(k)));
  const run = (extra, cwd) => spawnSync('sh', ['-c', entry.bash], { input: JSON.stringify({ source: 'new' }), env: { ...base, ...extra }, cwd, encoding: 'utf8' });

  for (const extra of [{ COPILOT_PLUGIN_ROOT: root }, { PLUGIN_ROOT: root }]) {
    const result = run(extra, '/');
    assert.equal(result.status, 0, result.stderr);
    assert.match(JSON.parse(result.stdout).additionalContext, /Melxis Session Bootstrap/);
  }

  // Run from the plugin root with no variable set: the scripts are right
  // there, and the command still leaves them alone.
  const unset = run({}, root);
  assert.equal(unset.status, 0, unset.stderr);
  assert.equal(unset.stdout, '');
});
