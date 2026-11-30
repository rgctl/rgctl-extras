import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adapterRows, DEFAULT_TOOLS, loadRegistry, resolveAdapters } from '../lib/registry.js';

test('registry mirrors the core adapter set', () => {
  const registry = loadRegistry();
  assert.equal(registry.schema_version, 1);
  assert.ok(registry.agents.length >= 39, `expected >= 39 adapters, got ${registry.agents.length}`);
  const ids = registry.agents.map((agent) => agent.id);
  for (const id of ['cursor', 'claude', 'codex', 'agents', 'antigravity', 'zed', 'opencode']) {
    assert.ok(ids.includes(id), `missing adapter ${id}`);
  }
  for (const agent of registry.agents) {
    assert.match(agent.agent_dir, /^[.]/);
    assert.ok(agent.skills_subdir.length > 0);
  }
});

test('default tools match core and deduplicate shared destinations', () => {
  const registry = loadRegistry();
  const { destinations, warnings } = resolveAdapters(registry);
  assert.deepEqual(warnings, []);
  assert.ok(DEFAULT_TOOLS.includes('cursor'));
  const dirs = destinations.map((item) => item.dir);
  assert.equal(new Set(dirs).size, dirs.length, 'destinations must be unique');
  assert.ok(dirs.includes('.agents/skills'));
  assert.equal(dirs.filter((dir) => dir === '.agents/skills').length, 1);
});

test('tools all expands to every adapter destination', () => {
  const registry = loadRegistry();
  const { destinations } = resolveAdapters(registry, { tools: ['all'] });
  assert.ok(destinations.length > DEFAULT_TOOLS.length);
  assert.equal(new Set(destinations.map((item) => item.dir)).size, destinations.length);
});

test('unknown adapter ids warn and valid ones still resolve', () => {
  const registry = loadRegistry();
  const { destinations, warnings } = resolveAdapters(registry, { tools: ['claude', 'not-real'] });
  assert.equal(destinations.length, 1);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /unknown agent id "not-real"/);
});

test('all-unknown adapter ids fail', () => {
  const registry = loadRegistry();
  assert.throws(() => resolveAdapters(registry, { tools: ['not-real'] }), /no valid agent ids/);
});

test('global installs reject adapters without a global skills path', () => {
  const registry = loadRegistry();
  assert.throws(
    () => resolveAdapters(registry, { tools: ['amazon-q'], global: true }),
    /does not support --global/
  );
});

test('global installs use declared global paths', () => {
  const registry = loadRegistry();
  const { destinations } = resolveAdapters(registry, { tools: ['claude'], global: true });
  assert.equal(destinations[0].dir, '.claude/skills');
});

test('adapter rows expose both local and global paths', () => {
  const rows = adapterRows(loadRegistry());
  const claude = rows.find((row) => row.id === 'claude');
  assert.equal(claude.local, '.claude/skills');
  assert.equal(claude.global, '.claude/skills');
});
