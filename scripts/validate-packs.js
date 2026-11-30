#!/usr/bin/env node
/** Validate every pack under packs/ (manifests, skills, policies, framework rules). */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validatePack } from '../lib/validate.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKS = path.resolve(HERE, '..', 'packs');

function findPackDirs (dir) {
  const out = [];
  const walk = (current) => {
    if (!fs.existsSync(current)) return;
    const entries = fs.readdirSync(current, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name));
    if (entries.some((entry) => entry.isFile() && entry.name === 'pack.json')) out.push(current);
    for (const entry of entries) if (entry.isDirectory()) walk(path.join(current, entry.name));
  };
  walk(dir);
  return out;
}

const dirs = findPackDirs(PACKS);
const errors = [];
const ids = new Map();
const counts = {};

for (const dir of dirs) {
  const { manifest, errors: packErrors } = validatePack(dir);
  if (packErrors.length) {
    errors.push(...packErrors);
    continue;
  }
  if (ids.has(manifest.id)) {
    errors.push(`duplicate pack id "${manifest.id}" in ${ids.get(manifest.id)} and ${dir}`);
    continue;
  }
  ids.set(manifest.id, dir);
  counts[manifest.kind] = (counts[manifest.kind] ?? 0) + 1;
}

if (errors.length) {
  for (const error of errors) console.error(`error: ${error}`);
  console.error(`\n${errors.length} error(s) across ${dirs.length} pack(s)`);
  process.exit(1);
}

const summary = Object.entries(counts).map(([kind, count]) => `${count} ${kind}`).join(', ');
console.log(`validated ${dirs.length} packs (${summary})`);
