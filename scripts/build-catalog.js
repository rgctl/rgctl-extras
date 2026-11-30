#!/usr/bin/env node
/**
 * Build or check catalog.json from packs/.
 *
 * Usage:
 *   node scripts/build-catalog.js [--check]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listFiles, sha256, stableJson, toPosix } from '../lib/util.js';
import { validatePack } from '../lib/validate.js';
import { AGENT_HOST_IDS } from '../lib/agent-hosts.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const PACKS = path.join(ROOT, 'packs');
const CATALOG = path.join(ROOT, 'catalog.json');

export function findPackDirs (dir) {
  const out = [];
  const walk = (current) => {
    if (!fs.existsSync(current)) return;
    const entries = fs.readdirSync(current, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name));
    if (entries.some((entry) => entry.isFile() && entry.name === 'pack.json')) out.push(current);
    for (const entry of entries) {
      if (entry.isDirectory()) walk(path.join(current, entry.name));
    }
  };
  walk(dir);
  return out;
}

export function buildCatalogFrom (packsDir = PACKS, root = ROOT) {
  const dirs = findPackDirs(packsDir);
  const errors = [];
  const entries = [];
  const seen = new Map();

  for (const dir of dirs) {
    const { manifest, errors: packErrors } = validatePack(dir);
    if (packErrors.length) {
      errors.push(...packErrors);
      continue;
    }
    if (seen.has(manifest.id)) {
      errors.push(`duplicate pack id "${manifest.id}" in ${seen.get(manifest.id)} and ${toPosix(path.relative(root, dir))}`);
      continue;
    }
    seen.set(manifest.id, toPosix(path.relative(root, dir)));

    const files = listFiles(dir)
      .filter((rel) => rel !== 'pack.json')
      .map((rel) => ({ path: rel, sha256: sha256(fs.readFileSync(path.join(dir, rel))) }));

    const entry = {
      id: manifest.id,
      kind: manifest.kind,
      version: manifest.version,
      tier: manifest.tier,
      summary: manifest.summary,
      min_rgctl: manifest.min_rgctl,
      rgctl_schema: manifest.rgctl_schema ?? 1,
      license: manifest.license,
      tags: [...manifest.tags].sort(),
      network: false,
      source: toPosix(path.relative(root, dir)),
      files
    };
    if (manifest.description) entry.description = manifest.description;
    if (manifest.language) entry.language = manifest.language;
    if (manifest.tools) entry.tools = [...manifest.tools];
    if (manifest.kind === 'agent') entry.hosts = [...(manifest.hosts ?? AGENT_HOST_IDS)];
    entries.push(entry);
  }

  if (errors.length) {
    const error = new Error(`catalog build failed:\n${errors.join('\n')}`);
    error.errors = errors;
    throw error;
  }

  entries.sort((a, b) => a.id.localeCompare(b.id));
  return {
    schema_version: 1,
    generator: 'rgctl-extras/scripts/build-catalog.js',
    packs: entries
  };
}

function main () {
  const check = process.argv.includes('--check');
  const catalog = buildCatalogFrom();
  const text = stableJson(catalog);
  if (check) {
    const existing = fs.existsSync(CATALOG) ? fs.readFileSync(CATALOG, 'utf8') : '';
    if (existing !== text) {
      console.error('error: catalog.json is stale; run "node scripts/build-catalog.js"');
      process.exit(1);
    }
    console.log(`catalog.json is up to date (${catalog.packs.length} packs)`);
    return;
  }
  fs.writeFileSync(CATALOG, text);
  console.log(`wrote catalog.json (${catalog.packs.length} packs)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(`error: ${error.message}`);
    process.exit(1);
  }
}
