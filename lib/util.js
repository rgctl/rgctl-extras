#!/usr/bin/env node
/** Shared filesystem, hashing, semver, and frontmatter helpers (zero dependencies). */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const MANAGED_KEY = 'extras-managed';

export function sha256 (buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function sha256File (file) {
  return sha256(fs.readFileSync(file));
}

export function toPosix (value) {
  return value.split(path.sep).join('/');
}

export function fromPosix (value) {
  return value.split('/').join(path.sep);
}

export function readJson (file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function writeJson (file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

/** Recursively list files under dir, returning posix-relative paths sorted. */
export function listFiles (dir) {
  const out = [];
  const walk = (current, prefix) => {
    const entries = fs.readdirSync(current, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      const abs = path.join(current, entry.name);
      if (entry.isDirectory()) walk(abs, rel);
      else if (entry.isFile()) out.push(rel);
    }
  };
  walk(dir, '');
  return out.sort();
}

/**
 * Parse the simple YAML frontmatter used by skill files.
 * Supports `key: value`, quoted values, and `>-` / `|` blocks (value joined with spaces).
 */
export function parseFrontmatter (text) {
  if (!text.startsWith('---\n') && !text.startsWith('---\r\n')) return null;
  const newline = text.startsWith('---\r\n') ? '\r\n' : '\n';
  const start = 3 + newline.length;
  const closeAt = text.indexOf(`${newline}---`, start);
  if (closeAt < 0) return null;
  const block = text.slice(start, closeAt);
  const data = {};
  const lines = block.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i];
    if (!raw.trim() || raw.trim().startsWith('#')) continue;
    const match = /^([A-Za-z0-9_.-]+):\s*(.*)$/.exec(raw);
    if (!match) continue;
    const key = match[1];
    let value = match[2].trim();
    if (value === '>-' || value === '>' || value === '|' || value === '|-') {
      const parts = [];
      while (i + 1 < lines.length && /^\s+/.test(lines[i + 1])) {
        parts.push(lines[i + 1].trim());
        i += 1;
      }
      value = parts.join(' ').trim();
    } else if (value.startsWith('"') && value.endsWith('"')) {
      try { value = JSON.parse(value); } catch { /* keep raw */ }
    } else if (value.startsWith("'") && value.endsWith("'")) {
      value = value.slice(1, -1);
    }
    data[key] = value;
  }
  return { data, start, closeAt, bodyStart: closeAt + newline.length + 3, newline };
}

/** Add or replace the extras-managed marker in a Markdown file. */
export function stampManaged (text, marker) {
  const fm = parseFrontmatter(text);
  if (!fm) {
    const newline = text.includes('\r\n') ? '\r\n' : '\n';
    return `---${newline}${MANAGED_KEY}: "${marker}"${newline}---${newline}${newline}${text}`;
  }
  const block = text.slice(fm.start, fm.closeAt);
  const lines = block.split(/\r?\n/).filter((line) => !line.trimStart().startsWith(`${MANAGED_KEY}:`));
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
  lines.push(`${MANAGED_KEY}: "${marker}"`);
  const newline = fm.newline;
  const after = text.slice(fm.closeAt + 3 + newline.length);
  const body = after.startsWith(newline) ? after.slice(newline.length) : after;
  return `---${newline}${lines.join(newline)}${newline}---${newline}${body}`;
}

export function readManaged (text) {
  const fm = parseFrontmatter(text);
  if (!fm) return null;
  return fm.data[MANAGED_KEY] ?? null;
}

/** Compare two `x.y.z` versions; returns -1, 0, 1. */
export function compareSemver (a, b) {
  const parse = (v) => String(v).replace(/^v/, '').split('-')[0].split('.').map((n) => Number.parseInt(n, 10) || 0);
  const left = parse(a);
  const right = parse(b);
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

export function isSemver (value) {
  return typeof value === 'string' && /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(value);
}

export function isKebab (value) {
  return typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}

/** Stable JSON: object keys sorted recursively, arrays preserved. */
export function stableJson (value) {
  const sort = (input) => {
    if (Array.isArray(input)) return input.map(sort);
    if (input && typeof input === 'object') {
      return Object.fromEntries(Object.keys(input).sort().map((key) => [key, sort(input[key])]));
    }
    return input;
  };
  return `${JSON.stringify(sort(value), null, 2)}\n`;
}
