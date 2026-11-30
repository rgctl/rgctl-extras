import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { validatePack } from '../lib/validate.js';
import { cleanup, tempDir, writeAgentPack, writeSkillPack } from './helpers.js';

test('skill without description fails validation', () => {
  const root = tempDir();
  try {
    const dir = writeSkillPack(root, 'bad-skill', {
      skill: `---
name: bad-skill
---

# bad
\`\`\`bash
rgctl -f json status
\`\`\`
`
    });
    const { errors } = validatePack(dir);
    assert.ok(errors.some((error) => /missing "description"/.test(error)), errors.join('\n'));
  } finally {
    cleanup(root);
  }
});

test('skill graph commands must use -f json', () => {
  const root = tempDir();
  try {
    const dir = writeSkillPack(root, 'no-json', {
      skill: `---
name: no-json
description: Test.
---

\`\`\`bash
rgctl find --limit 5
\`\`\`
`
    });
    const { errors } = validatePack(dir);
    assert.ok(errors.some((error) => /must use -f json/.test(error)), errors.join('\n'));
  } finally {
    cleanup(root);
  }
});

test('source skills must not ship an extras-managed marker', () => {
  const root = tempDir();
  try {
    const dir = writeSkillPack(root, 'pre-marked', {
      skill: `---
name: pre-marked
description: Test.
extras-managed: "pre-marked@0.1.0"
---

\`\`\`bash
rgctl -f json status
\`\`\`
`
    });
    const { errors } = validatePack(dir);
    assert.ok(errors.some((error) => /must not contain an extras-managed marker/.test(error)), errors.join('\n'));
  } finally {
    cleanup(root);
  }
});

test('skill name must match the pack id', () => {
  const root = tempDir();
  try {
    const dir = writeSkillPack(root, 'name-mismatch', {
      skill: `---
name: other-name
description: Test.
---

\`\`\`bash
rgctl -f json status
\`\`\`
`
    });
    const { errors } = validatePack(dir);
    assert.ok(errors.some((error) => /must equal pack id/.test(error)), errors.join('\n'));
  } finally {
    cleanup(root);
  }
});

test('policy validation rejects unknown keys and bad crossings', () => {
  const root = tempDir();
  try {
    const dir = path.join(root, 'bad-policy');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'pack.json'), `${JSON.stringify({
      id: 'bad-policy',
      kind: 'policy',
      version: '0.1.0',
      tier: 'official',
      summary: 'Test policy',
      min_rgctl: '0.4.30',
      license: 'MIT',
      tags: ['policy']
    }, null, 2)}\n`);
    fs.writeFileSync(path.join(dir, 'bad-policy.json'), `${JSON.stringify({
      max_impact_nodes: 'lots',
      forbidden_crossings: [['only-one']],
      surprise_key: true
    }, null, 2)}\n`);
    const { errors } = validatePack(dir);
    assert.ok(errors.some((error) => /unknown policy key/.test(error)), errors.join('\n'));
    assert.ok(errors.some((error) => /forbidden_crossings/.test(error)), errors.join('\n'));
    assert.ok(errors.some((error) => /max_impact_nodes must be an integer/.test(error)), errors.join('\n'));
  } finally {
    cleanup(root);
  }
});

test('manifest requires framework language for framework-rules', () => {
  const root = tempDir();
  try {
    const dir = path.join(root, 'no-language');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'pack.json'), `${JSON.stringify({
      id: 'no-language',
      kind: 'framework-rules',
      version: '0.1.0',
      tier: 'verified',
      summary: 'Test rules',
      min_rgctl: '0.4.30',
      license: 'MIT',
      tags: ['framework-rules']
    }, null, 2)}\n`);
    fs.writeFileSync(path.join(dir, 'no-language.toml'), 'language = "java"\n');
    const { errors } = validatePack(dir);
    assert.ok(errors.some((error) => /language is required/.test(error)), errors.join('\n'));
  } finally {
    cleanup(root);
  }
});

test('shipped packs all validate', () => {
  const packs = path.resolve('packs');
  const dirs = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(abs);
      else if (entry.name === 'pack.json') dirs.push(dir);
    }
  };
  walk(packs);
  assert.ok(dirs.length >= 11);
  for (const dir of dirs) {
    const { errors } = validatePack(dir);
    assert.deepEqual(errors, [], `${dir}: ${errors.join('; ')}`);
  }
});

test('agent pack requires AGENT.md and the graph contract sections', () => {
  const root = tempDir();
  try {
    const dir = writeAgentPack(root, 'bad-agent', {
      agent: `---
name: bad-agent
description: Test.
---

# bad-agent
`
    });
    const { errors } = validatePack(dir);
    assert.ok(errors.some((error) => /Graph Protocol/.test(error)), errors.join('\n'));
    assert.ok(errors.some((error) => /## Output/.test(error)), errors.join('\n'));
    assert.ok(errors.some((error) => /## Write Scope/.test(error)), errors.join('\n'));
  } finally {
    cleanup(root);
  }
});

test('agent name must equal the pack id', () => {
  const root = tempDir();
  try {
    const dir = writeAgentPack(root, 'id-agent', {
      agent: `---
name: other-agent
description: Test.
---

## Graph Protocol

\`\`\`bash
rgctl -f json status
\`\`\`

## Output

Report.

## Write Scope

Report only.
`
    });
    const { errors } = validatePack(dir);
    assert.ok(errors.some((error) => /must equal pack id/.test(error)), errors.join('\n'));
  } finally {
    cleanup(root);
  }
});

test('agent pack rejects unknown hosts', () => {
  const root = tempDir();
  try {
    const dir = writeAgentPack(root, 'host-agent', { manifest: { hosts: ['codex'] } });
    const { errors } = validatePack(dir);
    assert.ok(errors.some((error) => /unknown agent host "codex"/.test(error)), errors.join('\n'));
  } finally {
    cleanup(root);
  }
});

test('agent pack rejects extra files', () => {
  const root = tempDir();
  try {
    const dir = writeAgentPack(root, 'extra-agent');
    fs.writeFileSync(path.join(dir, 'notes.md'), 'extra');
    const { errors } = validatePack(dir);
    assert.ok(errors.some((error) => /exactly one AGENT\.md/.test(error)), errors.join('\n'));
  } finally {
    cleanup(root);
  }
});

test('agent pack rejects non-JSON graph commands and serve requirements', () => {
  const root = tempDir();
  try {
    const dir = writeAgentPack(root, 'cmd-agent', {
      agent: `---
name: cmd-agent
description: Test.
---

## Graph Protocol

\`\`\`bash
rgctl find --limit 5
rgctl serve
\`\`\`

## Output

Report.

## Write Scope

Report only.
`
    });
    const { errors } = validatePack(dir);
    assert.ok(errors.some((error) => /must use -f json/.test(error)), errors.join('\n'));
    assert.ok(errors.some((error) => /must not require rgctl serve/.test(error)), errors.join('\n'));
  } finally {
    cleanup(root);
  }
});
