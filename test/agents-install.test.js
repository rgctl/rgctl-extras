import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { loadCatalog } from '../lib/catalog.js';
import { addPacks, removePacks, verifyInstalls } from '../lib/install.js';
import { parseFrontmatter } from '../lib/util.js';
import { cleanup, tempDir } from './helpers.js';

const catalog = loadCatalog();
const AGENT = 'rgctl-perf-engineer';

test('agent packs default to claude and cursor', () => {
  const root = tempDir();
  try {
    const result = addPacks({ catalog, ids: [AGENT], root });
    assert.deepEqual(
      result.plan.map((item) => item.relPath).sort(),
      ['.claude/agents/rgctl-perf-engineer.md', '.cursor/agents/rgctl-perf-engineer.md']
    );
  } finally {
    cleanup(root);
  }
});

test('agent files carry host frontmatter and the marker', () => {
  const root = tempDir();
  try {
    addPacks({ catalog, ids: [AGENT], root, tools: 'claude,opencode' });
    const claude = fs.readFileSync(path.join(root, '.claude/agents/rgctl-perf-engineer.md'), 'utf8');
    const opencode = fs.readFileSync(path.join(root, '.opencode/agents/rgctl-perf-engineer.md'), 'utf8');
    const claudeFm = parseFrontmatter(claude);
    const opencodeFm = parseFrontmatter(opencode);
    assert.equal(claudeFm.data.name, AGENT);
    assert.equal(claudeFm.data['extras-managed'], `${AGENT}@0.1.0`);
    assert.equal(opencodeFm.data.mode, 'subagent');
    assert.equal(opencodeFm.data.name, undefined);
    assert.equal(opencodeFm.data['extras-managed'], `${AGENT}@0.1.0`);
  } finally {
    cleanup(root);
  }
});

test('--tools all installs every supported agent host', () => {
  const root = tempDir();
  try {
    addPacks({ catalog, ids: ['rgctl-threat-analyzer'], root, tools: 'all' });
    for (const rel of [
      '.claude/agents/rgctl-threat-analyzer.md',
      '.cursor/agents/rgctl-threat-analyzer.md',
      '.opencode/agents/rgctl-threat-analyzer.md',
      '.gemini/agents/rgctl-threat-analyzer.md'
    ]) {
      assert.equal(fs.existsSync(path.join(root, rel)), true, rel);
    }
  } finally {
    cleanup(root);
  }
});

test('unsupported hosts are skipped with a warning', () => {
  const root = tempDir();
  try {
    const result = addPacks({ catalog, ids: [AGENT], root, tools: 'codex,claude' });
    assert.deepEqual(result.plan.map((item) => item.relPath), ['.claude/agents/rgctl-perf-engineer.md']);
    assert.ok(result.warnings.some((warning) => /codex.*no subagent directory/.test(warning)));
  } finally {
    cleanup(root);
  }
});

test('agent install fails when no supported host is selected', () => {
  const root = tempDir();
  try {
    assert.throws(() => addPacks({ catalog, ids: [AGENT], root, tools: 'codex' }), /no supported agent host/);
    assert.equal(fs.existsSync(path.join(root, '.codex')), false);
  } finally {
    cleanup(root);
  }
});

test('a mixed skill and agent install resolves both destinations', () => {
  const root = tempDir();
  try {
    const result = addPacks({ catalog, ids: ['rgctl-onboard', AGENT], root, tools: 'claude' });
    const paths = result.plan.map((item) => item.relPath).sort();
    assert.deepEqual(paths, [
      '.claude/agents/rgctl-perf-engineer.md',
      '.claude/skills/rgctl-onboard/SKILL.md'
    ]);
  } finally {
    cleanup(root);
  }
});

test('agent packs install a single file and verify', () => {
  const root = tempDir();
  try {
    addPacks({ catalog, ids: ['rgctl-docs-generator'], root, tools: 'claude' });
    const lock = JSON.parse(fs.readFileSync(path.join(root, '.rgctl-extras/extras.lock.json'), 'utf8'));
    assert.equal(lock.packs['rgctl-docs-generator'].files.length, 1);
    assert.equal(verifyInstalls({ root }).ok, true);
  } finally {
    cleanup(root);
  }
});

test('remove deletes only the agent file and prunes empty dirs', () => {
  const root = tempDir();
  try {
    addPacks({ catalog, ids: [AGENT], root, tools: 'claude' });
    fs.writeFileSync(path.join(root, '.claude/agents/other.md'), 'keep');
    removePacks({ ids: [AGENT], root });
    assert.equal(fs.existsSync(path.join(root, '.claude/agents/rgctl-perf-engineer.md')), false);
    assert.equal(fs.existsSync(path.join(root, '.claude/agents/other.md')), true);
  } finally {
    cleanup(root);
  }
});

test('an agent restricted to one host skips the others', () => {
  const root = tempDir();
  try {
    const pack = {
      ...catalog.packs.find((entry) => entry.id === AGENT),
      hosts: ['gemini']
    };
    const scopedCatalog = { ...catalog, packs: [pack] };
    const result = addPacks({ catalog: scopedCatalog, ids: [AGENT], root, tools: 'claude,gemini' });
    assert.deepEqual(result.plan.map((item) => item.relPath), ['.gemini/agents/rgctl-perf-engineer.md']);
  } finally {
    cleanup(root);
  }
});

test('an agent restricted to a host that is not selected fails', () => {
  const root = tempDir();
  try {
    const pack = {
      ...catalog.packs.find((entry) => entry.id === AGENT),
      hosts: ['gemini']
    };
    const scopedCatalog = { ...catalog, packs: [pack] };
    assert.throws(
      () => addPacks({ catalog: scopedCatalog, ids: [AGENT], root, tools: 'claude' }),
      /supports none of the selected hosts/
    );
  } finally {
    cleanup(root);
  }
});

test('re-adding with fewer hosts is additive and keeps previous installs', () => {
  const root = tempDir();
  try {
    addPacks({ catalog, ids: [AGENT], root });
    const second = addPacks({ catalog, ids: [AGENT], root, tools: 'opencode' });
    assert.deepEqual(second.plan.map((item) => item.relPath), ['.opencode/agents/rgctl-perf-engineer.md']);
    assert.equal(fs.existsSync(path.join(root, '.claude/agents/rgctl-perf-engineer.md')), true);
    assert.equal(fs.existsSync(path.join(root, '.cursor/agents/rgctl-perf-engineer.md')), true);
    const lock = JSON.parse(fs.readFileSync(path.join(root, '.rgctl-extras/extras.lock.json'), 'utf8'));
    assert.equal(lock.packs[AGENT].files.length, 3);
  } finally {
    cleanup(root);
  }
});
