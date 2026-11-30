import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function tempDir (prefix = 'rgctl-extras-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export function cleanup (dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

export function skillManifest (id, overrides = {}) {
  return {
    id,
    kind: 'skill',
    version: '0.1.0',
    tier: 'official',
    summary: `Test pack ${id}`,
    min_rgctl: '0.4.30',
    rgctl_schema: 1,
    license: 'MIT',
    tags: ['test'],
    network: false,
    ...overrides
  };
}

export function writeSkillPack (root, id, { manifest = {}, skill = null, dirName = id } = {}) {
  const dir = path.join(root, dirName);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'pack.json'), `${JSON.stringify(skillManifest(id, manifest), null, 2)}\n`);
  const body = skill ?? `---
name: ${id}
description: Test skill.
---

# ${id}

\`\`\`bash
rgctl -f json status
\`\`\`
`;
  fs.writeFileSync(path.join(dir, 'SKILL.md'), body);
  return dir;
}

export function agentManifest (id, overrides = {}) {
  return {
    id,
    kind: 'agent',
    version: '0.1.0',
    tier: 'official',
    summary: `Test agent ${id}`,
    min_rgctl: '0.4.30',
    rgctl_schema: 1,
    license: 'MIT',
    tags: ['agent'],
    hosts: ['claude', 'cursor'],
    network: false,
    ...overrides
  };
}

export function writeAgentPack (root, id, { manifest = {}, agent = null, dirName = id } = {}) {
  const dir = path.join(root, dirName);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'pack.json'), `${JSON.stringify(agentManifest(id, manifest), null, 2)}\n`);
  const body = agent ?? `---
name: ${id}
description: Test agent.
---

# ${id}

## Graph Protocol

\`\`\`bash
rgctl -f json status
\`\`\`

## Output

\`OUT.md\`

## Write Scope

\`OUT.md\` only.
`;
  fs.writeFileSync(path.join(dir, 'AGENT.md'), body);
  return dir;
}
