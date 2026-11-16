import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { readSurface, compareSurfaces, applyAllowed } from './release-surface.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;

function surface(overrides = {}) {
  return {
    skills: [{ path: 'skills/memory/SKILL.md', folder: 'memory', name: 'melxis-memory' }],
    manifests: [{ path: '.claude-plugin/plugin.json', name: 'melxis', version: '1.0.0' }],
    marketplaces: [{ path: '.claude-plugin/marketplace.json', name: 'market', plugins: [{ name: 'melxis', version: '1.0.0' }] }],
    mcpServers: [{ path: '.mcp.json', name: 'melxis', url: 'https://example.test' }],
    hookFiles: [{ path: 'hooks/hooks.json', events: ['SessionStart', 'Stop'], digest: 'aaa' }],
    sessionStart: [{ variant: 'default', source: 'startup', chars: 10, bytes: 10, digest: 'bbb' }],
    ...overrides,
  };
}

const bumped = { manifests: [{ path: '.claude-plugin/plugin.json', name: 'melxis', version: '1.1.0' }] };
const breakingIds = (findings) => findings.filter((f) => f.level === 'breaking').map((f) => f.id);

// The walk is what keeps the check honest: if it stopped finding the files,
// every comparison would come back empty and read as "nothing changed".
test('the surface of this repository is found by walking it', () => {
  const found = readSurface(ROOT);
  assert.deepEqual(found.skills.map((s) => s.folder).sort(), ['memory', 'setup', 'task']);
  assert.ok(found.skills.every((s) => s.name), 'every skill has a frontmatter name');
  assert.ok(found.manifests.length >= 2, 'plugin manifests');
  assert.ok(found.marketplaces.length >= 2, 'marketplace files');
  assert.ok(found.mcpServers.some((s) => s.name === 'melxis' && s.url), 'the Melxis MCP server');
  assert.ok(found.hookFiles.some((h) => h.events.includes('SessionStart')), 'a hooks file with SessionStart');
  assert.ok(found.sessionStart.some((o) => o.variant === 'default' && o.source === 'startup' && o.bytes > 0), 'session-start text');
});

test('an identical surface with a bumped version has no findings', () => {
  assert.deepEqual(compareSurfaces(surface(), surface(bumped), { release: true }), []);
});

test('a renamed skill folder is breaking even when the skill name stays', () => {
  const next = surface({ ...bumped, skills: [{ path: 'skills/melxis-memory/SKILL.md', folder: 'melxis-memory', name: 'melxis-memory' }] });
  assert.deepEqual(breakingIds(compareSurfaces(surface(), next)), ['skill-folder:memory']);
});

test('a renamed skill name is breaking even when the folder stays', () => {
  const next = surface({ ...bumped, skills: [{ path: 'skills/memory/SKILL.md', folder: 'memory', name: 'memory' }] });
  assert.deepEqual(breakingIds(compareSurfaces(surface(), next)), ['skill-name:melxis-memory']);
});

test('a moved hooks file and a dropped hook event are breaking', () => {
  const moved = surface({ ...bumped, hookFiles: [{ path: 'plugin/hooks/hooks.json', events: ['SessionStart', 'Stop'], digest: 'aaa' }] });
  assert.deepEqual(breakingIds(compareSurfaces(surface(), moved)), ['hooks-file:hooks/hooks.json']);
  const dropped = surface({ ...bumped, hookFiles: [{ path: 'hooks/hooks.json', events: ['SessionStart'], digest: 'ccc' }] });
  assert.deepEqual(breakingIds(compareSurfaces(surface(), dropped)), ['hook-event:hooks/hooks.json:Stop']);
});

test('a changed hooks file and a changed session-start text are notices', () => {
  const next = surface({
    ...bumped,
    hookFiles: [{ path: 'hooks/hooks.json', events: ['SessionStart', 'Stop'], digest: 'ccc' }],
    sessionStart: [{ variant: 'default', source: 'startup', chars: 12, bytes: 12, digest: 'ddd' }],
  });
  const findings = compareSurfaces(surface(), next);
  assert.deepEqual(breakingIds(findings), []);
  assert.deepEqual(findings.map((f) => f.id), ['hooks-changed:hooks/hooks.json', 'session-start:default:startup']);
});

test('a renamed marketplace, MCP server or server URL is breaking', () => {
  const next = surface({
    ...bumped,
    marketplaces: [{ path: '.claude-plugin/marketplace.json', name: 'other', plugins: [{ name: 'melxis', version: '1.1.0' }] }],
    mcpServers: [{ path: '.mcp.json', name: 'melxis', url: 'https://moved.test' }],
  });
  assert.deepEqual(breakingIds(compareSurfaces(surface(), next)), ['marketplace-name:.claude-plugin/marketplace.json', 'mcp-url:melxis']);
  const gone = surface({ ...bumped, mcpServers: [{ path: '.mcp.json', name: 'renamed', url: 'https://example.test' }] });
  assert.deepEqual(breakingIds(compareSurfaces(surface(), gone)), ['mcp-server:melxis']);
});

test('an unchanged version is a notice while developing and breaking at release', () => {
  const developing = compareSurfaces(surface(), surface());
  assert.deepEqual(developing.map((f) => [f.level, f.id]), [['notice', 'version:.claude-plugin/plugin.json']]);
  assert.deepEqual(breakingIds(compareSurfaces(surface(), surface(), { release: true })), ['version:.claude-plugin/plugin.json']);
  const older = surface({ manifests: [{ path: '.claude-plugin/plugin.json', name: 'melxis', version: '0.9.9' }] });
  assert.deepEqual(breakingIds(compareSurfaces(surface(), older, { release: true })), ['version:.claude-plugin/plugin.json']);
});

test('an acknowledged finding stops blocking, and an acknowledgement that matches nothing is reported', () => {
  const next = surface({ ...bumped, skills: [{ path: 'skills/m/SKILL.md', folder: 'm', name: 'melxis-memory' }] });
  const result = applyAllowed(compareSurfaces(surface(), next), ['skill-folder:memory', 'skill-folder:never']);
  assert.deepEqual(result.blocking, []);
  assert.deepEqual(result.acknowledged.map((f) => f.id), ['skill-folder:memory']);
  assert.deepEqual(result.stale, ['skill-folder:never']);
});

test('the command reports that it could not run when the base release cannot be read', () => {
  const run = spawnSync(process.execPath, [join(ROOT, 'scripts/check-release-surface.mjs'), '--base', 'no-such-release'], { encoding: 'utf8' });
  assert.equal(run.status, 2);
  assert.match(run.stderr, /Could not check the release surface/);
});
