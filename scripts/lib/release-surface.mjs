import { readdirSync, readFileSync } from 'node:fs';
import { join, basename, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

// The public surface of a release: the names and files that an installed
// client, or a user's habit, depends on. A skill folder is a command name in
// Claude Code, a marketplace name is part of the install command, a hooks file
// path is what a client trusts. Renaming any of them passes every unit test
// and still breaks people who already installed the previous release, so the
// surface of the tree about to ship is compared with the surface of the last
// release tag.
//
// Everything is discovered by walking the tree. A fixed list of paths would
// keep reporting "no difference" for a file that has moved away.

const SKIP_DIRS = new Set(['.git', 'node_modules', 'evals', 'dist', 'fixtures']);
const SESSION_SOURCES = ['startup', 'resume', 'compact', 'clear'];

function walk(root, dir = '') {
  const out = [];
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    const rel = dir ? `${dir}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) out.push(...walk(root, rel));
    } else if (entry.isFile()) {
      out.push(rel);
    }
  }
  return out;
}

function readJson(root, rel) {
  return JSON.parse(readFileSync(join(root, rel), 'utf8'));
}

function digest(text) {
  return createHash('sha256').update(text).digest('hex').slice(0, 12);
}

function frontmatterName(text) {
  const block = /^---\n([\s\S]*?)\n---/.exec(text);
  const line = block && /^name:\s*(.+)$/m.exec(block[1]);
  return line ? line[1].trim().replace(/^["']|["']$/g, '') : null;
}

function sessionStartOutputs(root, scriptRel, variants) {
  const outputs = [];
  for (const variant of variants) {
    for (const source of SESSION_SOURCES) {
      const text = execFileSync(process.execPath, [join(root, scriptRel), ...(variant ? [variant] : [])], {
        input: JSON.stringify({ source }),
        env: { ...process.env, MELXIS_WRITE_POLICY: 'auto' },
        encoding: 'utf8',
      });
      outputs.push({
        variant: variant || 'default',
        source,
        chars: text.length,
        bytes: Buffer.byteLength(text, 'utf8'),
        digest: digest(text),
      });
    }
  }
  return outputs;
}

export function readSurface(root) {
  const files = walk(root);
  const surface = { skills: [], manifests: [], marketplaces: [], mcpServers: [], hookFiles: [], sessionStart: [] };

  for (const rel of files) {
    const name = basename(rel);
    const parent = basename(dirname(rel));

    if (name === 'SKILL.md' && basename(dirname(dirname(rel))) === 'skills') {
      surface.skills.push({ path: rel, folder: parent, name: frontmatterName(readFileSync(join(root, rel), 'utf8')) });
    } else if (name === 'plugin.json') {
      const json = readJson(root, rel);
      surface.manifests.push({ path: rel, name: json.name ?? null, version: json.version ?? null });
    } else if (name === 'marketplace.json') {
      const json = readJson(root, rel);
      surface.marketplaces.push({
        path: rel,
        name: json.name ?? null,
        plugins: (json.plugins ?? []).map((p) => ({ name: p.name ?? null, version: p.version ?? null })),
      });
    } else if (name === '.mcp.json' || name === 'mcp.json') {
      const servers = readJson(root, rel).mcpServers ?? {};
      for (const [server, config] of Object.entries(servers)) {
        surface.mcpServers.push({ path: rel, name: server, url: config.url ?? null });
      }
    } else if (name.endsWith('.json') && parent === 'hooks') {
      const text = readFileSync(join(root, rel), 'utf8');
      const hooks = JSON.parse(text).hooks;
      if (hooks && typeof hooks === 'object') {
        surface.hookFiles.push({ path: rel, events: Object.keys(hooks).sort(), digest: digest(text), text });
      }
    }
  }

  const scripts = files.filter((rel) => basename(rel) === 'on_session_start.mjs');
  if (scripts.length !== 1) {
    throw new Error(`expected one on_session_start.mjs in ${root}, found ${scripts.length}`);
  }
  // A client that gets a text of its own is selected by a `--client=` argument
  // in its hook definition. Only the variants a tree defines are run for it:
  // an older tree ignores an argument it does not know and would answer with
  // the default text, which would then be compared as if it were that client's.
  const variants = new Set(['']);
  for (const hookFile of surface.hookFiles) {
    for (const match of hookFile.text.matchAll(/--client=[a-z0-9_-]+/g)) variants.add(match[0]);
  }
  surface.sessionStart = sessionStartOutputs(root, scripts[0], [...variants]);
  for (const hookFile of surface.hookFiles) delete hookFile.text;

  for (const list of Object.values(surface)) list.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  return surface;
}

function versionParts(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version ?? '');
  return match ? match.slice(1).map(Number) : null;
}

function isNewer(next, prev) {
  const a = versionParts(next);
  const b = versionParts(prev);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return false;
}

// Compares two surfaces. A `breaking` finding is something a user of the
// previous release would lose; it stops the check until it is acknowledged by
// its id. A `notice` is a change worth a line in the release notes.
// `release: true` is for the tree that is about to be tagged: there, a version
// that has not moved past the previous release is breaking too.
export function compareSurfaces(prev, next, { release = false } = {}) {
  const findings = [];
  const breaking = (id, message) => findings.push({ level: 'breaking', id, message });
  const notice = (id, message) => findings.push({ level: 'notice', id, message });
  const values = (list, key) => new Set(list.map((item) => item[key]).filter((v) => v != null));

  for (const [key, label, why] of [
    ['folder', 'skill-folder', 'Claude Code names the skill command after its folder, so the command users type changes'],
    ['name', 'skill-name', 'clients that list skills by name, and prompts that mention it, no longer find it'],
  ]) {
    const before = values(prev.skills, key);
    const after = values(next.skills, key);
    for (const v of before) if (!after.has(v)) breaking(`${label}:${v}`, `skill ${key} "${v}" is gone — ${why}`);
    for (const v of after) if (!before.has(v)) notice(`${label}-added:${v}`, `new skill ${key} "${v}"`);
  }

  {
    const before = values(prev.manifests, 'name');
    const after = values(next.manifests, 'name');
    for (const v of before) if (!after.has(v)) breaking(`plugin-name:${v}`, `plugin name "${v}" is gone — installs and tool prefixes are keyed by it`);
  }
  for (const manifest of prev.manifests) {
    const same = next.manifests.find((m) => m.path === manifest.path);
    if (!same) {
      breaking(`manifest:${manifest.path}`, `manifest ${manifest.path} is gone — the client that reads it no longer sees a plugin here`);
    } else if (!isNewer(same.version, manifest.version)) {
      const message = `${manifest.path} is still at ${same.version} (previous release: ${manifest.version})`;
      if (release) breaking(`version:${manifest.path}`, `${message} — clients update on a version change`);
      else notice(`version:${manifest.path}`, `${message} — bump before the release`);
    }
  }
  for (const manifest of next.manifests) {
    if (!prev.manifests.some((m) => m.path === manifest.path)) notice(`manifest-added:${manifest.path}`, `new manifest ${manifest.path}`);
  }

  for (const marketplace of prev.marketplaces) {
    const same = next.marketplaces.find((m) => m.path === marketplace.path);
    if (!same) {
      breaking(`marketplace:${marketplace.path}`, `marketplace file ${marketplace.path} is gone — its users can no longer update`);
      continue;
    }
    if (same.name !== marketplace.name) {
      breaking(`marketplace-name:${marketplace.path}`, `marketplace name changed from "${marketplace.name}" to "${same.name}" in ${marketplace.path} — the install command names it`);
    }
    for (const plugin of marketplace.plugins) {
      if (!same.plugins.some((p) => p.name === plugin.name)) {
        breaking(`marketplace-plugin:${marketplace.path}:${plugin.name}`, `plugin "${plugin.name}" is no longer listed in ${marketplace.path}`);
      }
    }
  }
  for (const marketplace of next.marketplaces) {
    if (!prev.marketplaces.some((m) => m.path === marketplace.path)) notice(`marketplace-added:${marketplace.path}`, `new marketplace file ${marketplace.path}`);
  }

  {
    const before = values(prev.mcpServers, 'name');
    const after = values(next.mcpServers, 'name');
    for (const v of before) if (!after.has(v)) breaking(`mcp-server:${v}`, `MCP server "${v}" is gone — tool names and stored sign-ins are keyed by it`);
    for (const v of before) {
      if (!after.has(v)) continue;
      const urlsBefore = values(prev.mcpServers.filter((s) => s.name === v), 'url');
      const urlsAfter = values(next.mcpServers.filter((s) => s.name === v), 'url');
      for (const url of urlsAfter) {
        if (!urlsBefore.has(url)) breaking(`mcp-url:${v}`, `MCP server "${v}" now points at ${url} — users sign in again`);
      }
    }
  }

  for (const hookFile of prev.hookFiles) {
    const same = next.hookFiles.find((h) => h.path === hookFile.path);
    if (!same) {
      breaking(`hooks-file:${hookFile.path}`, `hooks file ${hookFile.path} is gone — the client that loads it runs no hooks`);
      continue;
    }
    for (const event of hookFile.events) {
      if (!same.events.includes(event)) breaking(`hook-event:${hookFile.path}:${event}`, `hook event ${event} is gone from ${hookFile.path}`);
    }
    if (same.digest !== hookFile.digest) {
      notice(`hooks-changed:${hookFile.path}`, `${hookFile.path} changed — a client that pins a trusted hash of its hooks (Codex) asks the user to approve them again`);
    }
  }
  for (const hookFile of next.hookFiles) {
    if (!prev.hookFiles.some((h) => h.path === hookFile.path)) notice(`hooks-added:${hookFile.path}`, `new hooks file ${hookFile.path} (${hookFile.events.join(', ')})`);
  }

  for (const output of next.sessionStart) {
    const same = prev.sessionStart.find((o) => o.variant === output.variant && o.source === output.source);
    const id = `session-start:${output.variant}:${output.source}`;
    if (!same) notice(id, `new session-start text for ${output.variant}/${output.source}: ${output.bytes} bytes`);
    else if (same.digest !== output.digest) notice(id, `session-start text for ${output.variant}/${output.source} changed: ${same.bytes} → ${output.bytes} bytes`);
  }
  for (const output of prev.sessionStart) {
    if (!next.sessionStart.some((o) => o.variant === output.variant && o.source === output.source)) {
      breaking(`session-start-gone:${output.variant}:${output.source}`, `session-start text for ${output.variant}/${output.source} is no longer produced`);
    }
  }

  return findings;
}

// Splits findings by the ids the caller acknowledged. An acknowledged id that
// matches nothing is returned as stale: left in place, it would silently cover
// the next change that happens to get the same id.
export function applyAllowed(findings, allowed) {
  const breakingIds = new Set(findings.filter((f) => f.level === 'breaking').map((f) => f.id));
  return {
    blocking: findings.filter((f) => f.level === 'breaking' && !allowed.includes(f.id)),
    acknowledged: findings.filter((f) => f.level === 'breaking' && allowed.includes(f.id)),
    notices: findings.filter((f) => f.level === 'notice'),
    stale: allowed.filter((id) => !breakingIds.has(id)),
  };
}
