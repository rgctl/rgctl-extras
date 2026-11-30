import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { loadCatalog, findPack, readPackFile } from '../lib/catalog.js';
import { buildCatalogFrom } from '../scripts/build-catalog.js';
import { stableJson } from '../lib/util.js';
import { cleanup, tempDir, writeSkillPack } from './helpers.js';

test('catalog contains the initial packs and is sorted', () => {
  const catalog = loadCatalog();
  const ids = catalog.packs.map((pack) => pack.id);
  assert.deepEqual(ids, [...ids].sort());
  for (const id of [
    'rgctl-onboard', 'rgctl-change-plan', 'rgctl-tests', 'rgctl-di-audit',
    'rgctl-perf-engineer', 'rgctl-test-generator', 'rgctl-docs-generator',
    'rgctl-tutorial-generator', 'rgctl-threat-analyzer', 'rgctl-architecture-reviewer',
    'rgctl-migration-planner', 'rgctl-refactorer', 'rgctl-incident-responder',
    'rgctl-api-impact-analyst',
    'java-micronaut', 'java-quarkus', 'java-guice-dagger', 'dotnet-minimal-api',
    'impact-budgets', 'strict-review', 'legacy-sunset'
  ]) {
    assert.ok(ids.includes(id), `missing ${id}`);
  }
});

test('agent entries expose hosts and the agent kind', () => {
  const catalog = loadCatalog();
  const agents = catalog.packs.filter((pack) => pack.kind === 'agent');
  assert.equal(agents.length, 10);
  for (const agent of agents) {
    assert.deepEqual(agent.hosts, ['claude', 'cursor', 'opencode', 'gemini']);
    assert.ok(agent.description.length > 0);
  }
});

test('every catalog file hash matches its pack file', () => {
  const catalog = loadCatalog();
  for (const pack of catalog.packs) {
    for (const rel of pack.files.map((file) => file.path)) {
      assert.doesNotThrow(() => readPackFile(pack, rel), `${pack.id}/${rel}`);
    }
  }
});

test('catalog build is deterministic', () => {
  const first = buildCatalogFrom();
  const second = buildCatalogFrom();
  assert.deepEqual(first, second);
});

test('duplicate pack ids fail the catalog build', () => {
  const root = tempDir();
  try {
    writeSkillPack(path.join(root, 'packs'), 'duplicate-pack', { dirName: 'a' });
    writeSkillPack(path.join(root, 'packs'), 'duplicate-pack', { dirName: 'b' });
    assert.throws(() => buildCatalogFrom(path.join(root, 'packs'), root), /duplicate pack id/);
  } finally {
    cleanup(root);
  }
});

test('unknown pack lookup lists available ids', () => {
  const catalog = loadCatalog();
  assert.throws(() => findPack(catalog, 'nope'), /unknown pack "nope"/);
});

test('committed catalog.json is current', () => {
  const catalog = loadCatalog();
  const onDisk = fs.readFileSync(path.join(process.cwd(), 'catalog.json'), 'utf8');
  assert.equal(onDisk, stableJson(buildCatalogFrom()));
  const sources = new Set(catalog.packs.map((pack) => pack.source));
  assert.equal(sources.size, catalog.packs.length, 'pack sources must be unique');
});
