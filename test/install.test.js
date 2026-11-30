import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { loadCatalog } from '../lib/catalog.js';
import { addPacks, removePacks, verifyInstalls } from '../lib/install.js';
import { cleanup, tempDir } from './helpers.js';

const catalog = loadCatalog();

function installedPath (root, rel) {
  return path.join(root, rel);
}

test('add installs a skill into selected adapters with a managed marker', () => {
  const root = tempDir();
  try {
    const result = addPacks({ catalog, ids: ['rgctl-onboard'], tools: 'claude,agents', root });
    assert.equal(result.plan.length, 2);
    for (const rel of ['.claude/skills/rgctl-onboard/SKILL.md', '.agents/skills/rgctl-onboard/SKILL.md']) {
      const text = fs.readFileSync(installedPath(root, rel), 'utf8');
      assert.match(text, /^---/);
      assert.match(text, /extras-managed: "rgctl-onboard@0\.1\.0"/);
    }
    const lock = JSON.parse(fs.readFileSync(path.join(root, '.rgctl-extras/extras.lock.json'), 'utf8'));
    assert.equal(lock.packs['rgctl-onboard'].files.length, 2);
  } finally {
    cleanup(root);
  }
});

test('re-adding an unchanged pack is a no-op', () => {
  const root = tempDir();
  try {
    addPacks({ catalog, ids: ['rgctl-tests'], tools: 'claude', root });
    const second = addPacks({ catalog, ids: ['rgctl-tests'], tools: 'claude', root });
    assert.deepEqual(second.plan.map((item) => item.status), ['unchanged']);
  } finally {
    cleanup(root);
  }
});

test('modified files are preserved unless --force is used', () => {
  const root = tempDir();
  try {
    addPacks({ catalog, ids: ['rgctl-tests'], tools: 'claude', root });
    const file = installedPath(root, '.claude/skills/rgctl-tests/SKILL.md');
    fs.appendFileSync(file, '\nuser edit\n');
    assert.throws(
      () => addPacks({ catalog, ids: ['rgctl-tests'], tools: 'claude', root }),
      /refusing to overwrite modified files/
    );
    const forced = addPacks({ catalog, ids: ['rgctl-tests'], tools: 'claude', root, force: true });
    assert.equal(forced.plan[0].status, 'overwritten');
    assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /user edit/);
  } finally {
    cleanup(root);
  }
});

test('dry run writes nothing', () => {
  const root = tempDir();
  try {
    const result = addPacks({ catalog, ids: ['rgctl-onboard'], tools: 'claude', root, dryRun: true });
    assert.equal(result.dryRun, true);
    assert.equal(fs.existsSync(path.join(root, '.claude')), false);
    assert.equal(fs.existsSync(path.join(root, '.rgctl-extras')), false);
  } finally {
    cleanup(root);
  }
});

test('verify reports missing and modified files', () => {
  const root = tempDir();
  try {
    addPacks({ catalog, ids: ['rgctl-onboard'], tools: 'claude', root });
    let verify = verifyInstalls({ root });
    assert.equal(verify.ok, true);
    fs.rmSync(installedPath(root, '.claude/skills/rgctl-onboard/SKILL.md'));
    verify = verifyInstalls({ root });
    assert.equal(verify.ok, false);
    assert.equal(verify.results[0].status, 'missing');
  } finally {
    cleanup(root);
  }
});

test('remove deletes only locked files', () => {
  const root = tempDir();
  try {
    addPacks({ catalog, ids: ['rgctl-onboard'], tools: 'claude', root });
    fs.writeFileSync(path.join(root, '.claude/skills/unrelated.txt'), 'keep me');
    removePacks({ ids: ['rgctl-onboard'], root });
    assert.equal(fs.existsSync(installedPath(root, '.claude/skills/rgctl-onboard/SKILL.md')), false);
    assert.equal(fs.existsSync(path.join(root, '.claude/skills/unrelated.txt')), true);
    const lock = JSON.parse(fs.readFileSync(path.join(root, '.rgctl-extras/extras.lock.json'), 'utf8'));
    assert.equal(lock.packs['rgctl-onboard'], undefined);
  } finally {
    cleanup(root);
  }
});

test('remove refuses to delete a modified file without --force', () => {
  const root = tempDir();
  try {
    addPacks({ catalog, ids: ['rgctl-onboard'], tools: 'claude', root });
    const file = installedPath(root, '.claude/skills/rgctl-onboard/SKILL.md');
    fs.appendFileSync(file, '\nuser edit\n');
    assert.throws(() => removePacks({ ids: ['rgctl-onboard'], root }), /refusing to delete modified files/);
    removePacks({ ids: ['rgctl-onboard'], root, force: true });
    assert.equal(fs.existsSync(file), false);
  } finally {
    cleanup(root);
  }
});

test('policy packs install into .rgctl-extras/policies', () => {
  const root = tempDir();
  try {
    addPacks({ catalog, ids: ['impact-budgets'], root });
    const file = path.join(root, '.rgctl-extras/policies/impact-budgets.json');
    assert.equal(fs.existsSync(file), true);
    const policy = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(policy.max_impact_nodes, 250);
  } finally {
    cleanup(root);
  }
});

test('framework-rules packs are refused by add', () => {
  const root = tempDir();
  try {
    assert.throws(
      () => addPacks({ catalog, ids: ['java-micronaut'], root }),
      /framework-rules pack and cannot be installed/
    );
  } finally {
    cleanup(root);
  }
});

test('minimum rgctl version is enforced', () => {
  const root = tempDir();
  try {
    assert.throws(
      () => addPacks({ catalog, ids: ['rgctl-onboard'], tools: 'claude', root, rgctlVersion: '0.4.0' }),
      /requires rgctl >= 0\.4\.30/
    );
  } finally {
    cleanup(root);
  }
});

test('--ignore-compat skips the version gate', () => {
  const root = tempDir();
  try {
    assert.doesNotThrow(() => addPacks({
      catalog, ids: ['rgctl-onboard'], tools: 'claude', root, rgctlVersion: '0.4.0', ignoreCompat: true
    }));
  } finally {
    cleanup(root);
  }
});

test('CLI emits a JSON envelope and non-zero exit on drift', () => {
  const root = tempDir();
  try {
    const add = spawnSync(process.execPath, ['bin/extras.js', 'add', 'rgctl-tests', '--root', root, '--tools', 'claude', '--json'], {
      cwd: path.resolve('.'), encoding: 'utf8'
    });
    assert.equal(add.status, 0, add.stderr);
    const payload = JSON.parse(add.stdout);
    assert.equal(payload.command, 'add');
    assert.equal(payload.ok, true);

    fs.appendFileSync(path.join(root, '.claude/skills/rgctl-tests/SKILL.md'), 'edit');
    const verify = spawnSync(process.execPath, ['bin/extras.js', 'verify', '--root', root, '--json'], {
      cwd: path.resolve('.'), encoding: 'utf8'
    });
    assert.equal(verify.status, 1);
    const report = JSON.parse(verify.stdout);
    assert.equal(report.ok, false);
    assert.equal(report.files[0].status, 'modified');
  } finally {
    cleanup(root);
  }
});
