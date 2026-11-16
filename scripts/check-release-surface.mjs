#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readSurface, compareSurfaces, applyAllowed } from './lib/release-surface.mjs';

// Compares the public surface of this working tree with the previous release.
//
//   node scripts/check-release-surface.mjs [--base <ref>] [--release] [--allow <id>]... [--json]
//
// --base     the release to compare with; the newest tag reachable from HEAD
//            when omitted
// --release  the tree is about to be tagged: an unchanged version is breaking
// --allow    acknowledge one breaking finding by the id printed next to it
//
// Exit status: 0 nothing unacknowledged, 1 a breaking change needs a decision,
// 2 the check could not run. A check that could not run is never reported as a
// pass.

const ROOT = new URL('../', import.meta.url).pathname;

function parseArgs(argv) {
  const options = { base: null, release: false, json: false, allow: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--release') options.release = true;
    else if (arg === '--json') options.json = true;
    else if (arg === '--base' || arg === '--allow') {
      const value = argv[i + 1];
      if (value === undefined) throw new Error(`${arg} needs a value`);
      if (arg === '--base') options.base = value;
      else options.allow.push(value);
      i += 1;
    } else throw new Error(`unknown argument: ${arg}`);
  }
  return options;
}

function git(args, extra = {}) {
  return execFileSync('git', ['-C', ROOT, ...args], { maxBuffer: 512 * 1024 * 1024, ...extra });
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const base = options.base ?? git(['describe', '--tags', '--abbrev=0'], { encoding: 'utf8' }).trim();
  const commit = git(['rev-parse', '--verify', `${base}^{commit}`], { encoding: 'utf8' }).trim();

  const dir = mkdtempSync(join(tmpdir(), 'melxis-release-surface-'));
  let findings;
  try {
    execFileSync('tar', ['-x', '-C', dir], { input: git(['archive', '--format=tar', commit]) });
    findings = compareSurfaces(readSurface(dir), readSurface(ROOT), { release: options.release });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  const result = applyAllowed(findings, options.allow);
  if (options.json) {
    console.log(JSON.stringify({ base, commit, ...result }, null, 2));
  } else {
    console.log(`Public surface compared with ${base} (${commit.slice(0, 7)})`);
    const section = (title, items, format) => {
      if (!items.length) return;
      console.log(`\n${title}`);
      for (const item of items) console.log(`  ${format(item)}`);
    };
    section('Breaking — decide, then fix or pass --allow <id>:', result.blocking, (f) => `[${f.id}] ${f.message}`);
    section('Breaking, acknowledged:', result.acknowledged, (f) => `[${f.id}] ${f.message}`);
    section('--allow ids that match nothing — remove them:', result.stale, (id) => id);
    section('Changes to mention in the release notes:', result.notices, (f) => f.message);
    if (!findings.length) console.log('\nNo difference in the public surface.');
  }
  return result.blocking.length || result.stale.length ? 1 : 0;
}

try {
  process.exitCode = main();
} catch (error) {
  console.error(`Could not check the release surface: ${error.message}`);
  process.exitCode = 2;
}
