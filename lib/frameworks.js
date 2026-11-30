#!/usr/bin/env node
/** Export and apply framework-rule packs to an rgctl source checkout. */
import fs from 'node:fs';
import path from 'node:path';
import { findPack, packFiles, readPackFile } from './catalog.js';
import { parseFrameworkToml } from './validate.js';

const FRAMEWORKS_SUBDIR = path.join('crates', 'rgctl-plugin-helpers', 'frameworks');
const REBUILD_COMMAND = 'cargo build --release --locked --bin rgctl';

function frameworkFile (pack) {
  const files = packFiles(pack).filter((rel) => rel.endsWith('.toml'));
  if (files.length !== 1) throw new Error(`framework pack ${pack.id} must contain exactly one TOML file`);
  return files[0];
}

function assertFrameworkPack (pack) {
  if (pack.kind !== 'framework-rules') throw new Error(`pack "${pack.id}" is not a framework-rules pack`);
}

function parseRules (pack) {
  const rel = frameworkFile(pack);
  const text = readPackFile(pack, rel).toString('utf8');
  const parsed = parseFrameworkToml(text, { file: rel });
  if (parsed.errors.length) throw new Error(`invalid framework rules in ${pack.id}:\n${parsed.errors.join('\n')}`);
  return { rel, text, parsed };
}

function readCoreRuleIds (frameworksDir, { skipFile } = {}) {
  const byLanguage = new Map();
  for (const entry of fs.readdirSync(frameworksDir)) {
    if (!entry.endsWith('.toml')) continue;
    if (skipFile && entry === skipFile) continue;
    const text = fs.readFileSync(path.join(frameworksDir, entry), 'utf8');
    const language = /^\s*language\s*=\s*"([^"]+)"/m.exec(text)?.[1] ?? '';
    const ids = [...text.matchAll(/^\s*id\s*=\s*"([^"]+)"/gm)].map((match) => match[1]);
    if (!byLanguage.has(language)) byLanguage.set(language, new Map());
    for (const id of ids) byLanguage.get(language).set(id, entry);
  }
  return byLanguage;
}

export function exportPack ({ catalog, id, out = process.cwd(), force = false, dryRun = false }) {
  const pack = findPack(catalog, id);
  assertFrameworkPack(pack);
  const { rel, text } = parseRules(pack);
  const dest = path.join(path.resolve(out), path.basename(rel));
  if (fs.existsSync(dest) && !force) {
    throw new Error(`${dest} already exists (use --force to overwrite)`);
  }
  if (!dryRun) {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, text);
  }
  return { dest, dryRun, language: parseFrameworkToml(text, { file: rel }).language };
}

export function applyPack ({ catalog, id, checkout, force = false, dryRun = false }) {
  const pack = findPack(catalog, id);
  assertFrameworkPack(pack);
  if (!checkout) throw new Error('--checkout <path> is required');
  const root = path.resolve(checkout);
  const frameworksDir = path.join(root, FRAMEWORKS_SUBDIR);
  if (!fs.existsSync(frameworksDir) || !fs.statSync(frameworksDir).isDirectory()) {
    throw new Error(`${root} does not look like an rgctl core checkout (missing ${FRAMEWORKS_SUBDIR})`);
  }

  const { rel, parsed } = parseRules(pack);
  const filename = path.basename(rel);
  const dest = path.join(frameworksDir, filename);
  if (fs.existsSync(dest) && !force) {
    throw new Error(`${dest} already exists (use --force to overwrite)`);
  }

  const existing = readCoreRuleIds(frameworksDir, { skipFile: filename });
  const collisions = [];
  for (const rule of parsed.rules) {
    const file = existing.get(parsed.language)?.get(rule.id);
    if (file) collisions.push(`${rule.id} (already in ${file})`);
  }
  if (collisions.length) {
    throw new Error(`rule id collision with the core catalog:\n${collisions.map((c) => `  ${c}`).join('\n')}`);
  }

  if (!dryRun) fs.writeFileSync(dest, readPackFile(pack, rel));
  return {
    dest,
    dryRun,
    language: parsed.language,
    rules: parsed.rules.length,
    rebuild: REBUILD_COMMAND
  };
}
