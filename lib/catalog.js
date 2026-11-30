#!/usr/bin/env node
/** Catalog loading, pack lookup, and integrity-checked file reads. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256 } from './util.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '..');

export function loadCatalog () {
  const file = path.join(ROOT, 'catalog.json');
  if (!fs.existsSync(file)) throw new Error('catalog.json is missing; run "npm run catalog"');
  const catalog = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (catalog.schema_version !== 1 || !Array.isArray(catalog.packs)) {
    throw new Error('catalog.json has an unsupported schema (expected schema_version 1)');
  }
  return catalog;
}

export function findPack (catalog, id) {
  const pack = catalog.packs.find((entry) => entry.id === id);
  if (!pack) {
    const available = catalog.packs.map((entry) => entry.id).sort().join(', ');
    throw new Error(`unknown pack "${id}" (available: ${available})`);
  }
  return pack;
}

export function listPacks (catalog, { kind, tier, query } = {}) {
  return catalog.packs.filter((pack) => {
    if (kind && pack.kind !== kind) return false;
    if (tier && pack.tier !== tier) return false;
    if (query) {
      const haystack = `${pack.id} ${pack.summary} ${(pack.tags ?? []).join(' ')}`.toLowerCase();
      if (!haystack.includes(query.toLowerCase())) return false;
    }
    return true;
  });
}

export function packDir (pack) {
  return path.join(ROOT, pack.source);
}

/** Read a pack file and verify it matches the catalog digest. */
export function readPackFile (pack, relPath) {
  const file = path.join(packDir(pack), relPath);
  const buffer = fs.readFileSync(file);
  const entry = (pack.files ?? []).find((f) => f.path === relPath);
  if (!entry) throw new Error(`catalog is missing ${pack.id}/${relPath}`);
  const actual = sha256(buffer);
  if (actual !== entry.sha256) {
    throw new Error(`integrity check failed for ${pack.id}/${relPath} (run "npm run catalog")`);
  }
  return buffer;
}

export function packFiles (pack) {
  return (pack.files ?? []).map((file) => file.path);
}

export function primaryFile (pack) {
  const files = packFiles(pack);
  if (files.length === 0) throw new Error(`pack ${pack.id} has no files`);
  return files[0];
}
