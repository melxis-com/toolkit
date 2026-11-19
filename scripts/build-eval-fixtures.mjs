#!/usr/bin/env node
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { caseFixtures } from './lib/eval-world.mjs';

// Writes the fixed read responders of the eval cases from scripts/lib/eval-world.mjs.
// Edit the world there and run this; scripts/lib/eval-fixtures.test.mjs fails
// while the files on disk differ from what this writes.

const EVALS = fileURLToPath(new URL('../evals/', import.meta.url));

for (const [name, files] of Object.entries(caseFixtures())) {
  for (const [path, text] of Object.entries(files)) {
    const target = join(EVALS, name, 'mocks/melxis', path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, text);
  }
}
