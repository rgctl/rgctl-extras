import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareSemver, parseFrontmatter, readManaged, stampManaged } from '../lib/util.js';

const SOURCE = `---
name: demo
description: Demo skill.
---

# demo

Body line.
`;

test('stampManaged adds the marker without changing the body', () => {
  const stamped = stampManaged(SOURCE, 'demo@0.1.0');
  assert.match(stamped, /extras-managed: "demo@0\.1\.0"/);
  const body = stamped.slice(stamped.indexOf('---\n', 4) + 4);
  assert.equal(body, '\n# demo\n\nBody line.\n');
  assert.equal(readManaged(stamped), 'demo@0.1.0');
});

test('stampManaged is idempotent', () => {
  const once = stampManaged(SOURCE, 'demo@0.1.0');
  const twice = stampManaged(once, 'demo@0.1.0');
  assert.equal(twice, once);
  assert.equal((once.match(/extras-managed:/g) ?? []).length, 1);
});

test('stampManaged replaces an older marker', () => {
  const once = stampManaged(SOURCE, 'demo@0.1.0');
  const twice = stampManaged(once, 'demo@0.2.0');
  assert.match(twice, /demo@0\.2\.0/);
  assert.doesNotMatch(twice, /demo@0\.1\.0/);
});

test('stampManaged handles CRLF frontmatter', () => {
  const crlf = SOURCE.replace(/\n/g, '\r\n');
  const stamped = stampManaged(crlf, 'demo@0.1.0');
  assert.match(stamped, /extras-managed: "demo@0\.1\.0"\r\n/);
  assert.equal(readManaged(stamped), 'demo@0.1.0');
});

test('stampManaged adds frontmatter to Markdown without any', () => {
  const stamped = stampManaged('# title\n', 'demo@0.1.0');
  assert.equal(stamped, '---\nextras-managed: "demo@0.1.0"\n---\n\n# title\n');
  assert.equal(readManaged(stamped), 'demo@0.1.0');
});

test('frontmatter parser handles folded descriptions', () => {
  const fm = parseFrontmatter(SOURCE);
  assert.equal(fm.data.name, 'demo');
  assert.equal(fm.data.description, 'Demo skill.');
});

test('semver comparison', () => {
  assert.equal(compareSemver('0.4.30', '0.4.9'), 1);
  assert.equal(compareSemver('0.4.9', '0.4.30'), -1);
  assert.equal(compareSemver('v0.4.30', '0.4.30'), 0);
  assert.equal(compareSemver('1.0.0', '1.0.0-rc1'), 0);
});
