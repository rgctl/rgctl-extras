import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { AGENT_HOST_IDS, AGENT_DEFAULT_HOSTS, renderAgent, resolveAgentHosts } from '../lib/agent-hosts.js';
import { parseFrontmatter, stampManaged } from '../lib/util.js';
import { cleanup, tempDir } from './helpers.js';

const SOURCE = `---
name: demo-agent
description: >-
  A test agent with a folded description.
---

# demo-agent

## Graph Protocol

\`\`\`bash
rgctl -f json status
\`\`\`

## Output

Report.
`;

test('supported hosts are the four verified subagent directories', () => {
  assert.deepEqual(AGENT_HOST_IDS, ['claude', 'cursor', 'opencode', 'gemini']);
  assert.deepEqual(AGENT_DEFAULT_HOSTS, ['claude', 'cursor']);
});

test('agent defaults resolve to claude and cursor', () => {
  const { destinations, warnings } = resolveAgentHosts({});
  assert.deepEqual(destinations.map((d) => d.dir), ['.claude/agents', '.cursor/agents']);
  assert.deepEqual(warnings, []);
});

test('all expands to every supported host', () => {
  const { destinations } = resolveAgentHosts({ tools: ['all'] });
  assert.deepEqual(destinations.map((d) => d.id), ['claude', 'cursor', 'opencode', 'gemini']);
});

test('explicit tools skip unsupported hosts with a warning', () => {
  const { destinations, warnings } = resolveAgentHosts({ tools: 'codex,claude' });
  assert.equal(destinations.length, 1);
  assert.equal(destinations[0].id, 'claude');
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /codex.*no subagent directory/);
});

test('no supported host fails', () => {
  assert.throws(() => resolveAgentHosts({ tools: ['codex'] }), /no supported agent host/);
});

test('global installs use home-relative host directories', () => {
  const { destinations } = resolveAgentHosts({ tools: ['all'], global: true });
  assert.deepEqual(destinations.map((d) => d.dir), [
    '.claude/agents',
    '.cursor/agents',
    '.config/opencode/agents',
    '.gemini/agents'
  ]);
});

test('Claude and Cursor rendering keeps name and description', () => {
  for (const host of ['claude', 'cursor']) {
    const rendered = renderAgent(SOURCE, host);
    const fm = parseFrontmatter(rendered);
    assert.equal(fm.data.name, 'demo-agent');
    assert.equal(fm.data.description, 'A test agent with a folded description.');
    assert.equal(rendered.slice(fm.bodyStart), SOURCE.slice(parseFrontmatter(SOURCE).bodyStart));
  }
});

test('Gemini rendering keeps name and description', () => {
  const fm = parseFrontmatter(renderAgent(SOURCE, 'gemini'));
  assert.equal(fm.data.name, 'demo-agent');
  assert.equal(fm.data.description, 'A test agent with a folded description.');
});

test('OpenCode rendering uses mode: subagent and no name field', () => {
  const rendered = renderAgent(SOURCE, 'opencode');
  const fm = parseFrontmatter(rendered);
  assert.equal(fm.data.mode, 'subagent');
  assert.equal(fm.data.name, undefined);
  assert.equal(fm.data.description, 'A test agent with a folded description.');
  assert.equal(rendered.slice(fm.bodyStart), SOURCE.slice(parseFrontmatter(SOURCE).bodyStart));
});

test('rendering is deterministic and marker-safe', () => {
  const once = renderAgent(SOURCE, 'claude');
  const twice = renderAgent(SOURCE, 'claude');
  assert.equal(once, twice);
  const stamped = stampManaged(once, 'demo-agent@0.1.0');
  assert.match(stamped, /extras-managed: "demo-agent@0\.1\.0"/);
  assert.equal(stamped.slice(stamped.indexOf('---\n', 4) + 4), SOURCE.slice(parseFrontmatter(SOURCE).bodyStart).replace(/^\n/, ''));
});
