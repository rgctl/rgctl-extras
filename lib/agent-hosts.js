#!/usr/bin/env node
/** Subagent host directories, resolution, and rendering. */
import { parseFrontmatter } from './util.js';

/**
 * Verified subagent locations (2026-11-30). Paths are relative to the repo root or
 * to the user's home directory for `--global` installs.
 */
export const AGENT_HOSTS = {
  claude: {
    id: 'claude',
    local: '.claude/agents',
    global: '.claude/agents',
    nameField: true,
    mode: null
  },
  cursor: {
    id: 'cursor',
    local: '.cursor/agents',
    global: '.cursor/agents',
    nameField: true,
    mode: null
  },
  opencode: {
    id: 'opencode',
    local: '.opencode/agents',
    global: '.config/opencode/agents',
    nameField: false,
    mode: 'subagent'
  },
  gemini: {
    id: 'gemini',
    local: '.gemini/agents',
    global: '.gemini/agents',
    nameField: true,
    mode: null
  }
};

export const AGENT_HOST_IDS = Object.keys(AGENT_HOSTS);
export const AGENT_DEFAULT_HOSTS = ['claude', 'cursor'];

export function isAgentHost (id) {
  return Object.prototype.hasOwnProperty.call(AGENT_HOSTS, id);
}

/**
 * Resolve `--tools` into unique agent destinations.
 * Unknown adapter ids and adapters without a subagent directory are skipped with a warning.
 * @returns {{destinations: {id: string, dir: string}[], warnings: string[]}}
 */
export function resolveAgentHosts ({ tools, global = false } = {}) {
  const warnings = [];
  let requested;
  if (tools === undefined || tools === null) {
    requested = [...AGENT_DEFAULT_HOSTS];
  } else {
    const list = Array.isArray(tools) ? tools : String(tools).split(',');
    const cleaned = list.map((id) => id.trim()).filter(Boolean);
    requested = cleaned.includes('all') ? [...AGENT_HOST_IDS] : cleaned;
  }

  const destinations = new Map();
  for (const id of requested) {
    const host = AGENT_HOSTS[id];
    if (!host) {
      warnings.push(`agent packs: adapter "${id}" has no subagent directory (supported: ${AGENT_HOST_IDS.join(', ')})`);
      continue;
    }
    const dir = global ? host.global : host.local;
    if (!destinations.has(dir)) destinations.set(dir, { id, dir });
  }

  if (destinations.size === 0) {
    throw new Error(
      `no supported agent host selected (supported: ${AGENT_HOST_IDS.join(', ')}); ` +
      'agent packs install as subagents, not skills'
    );
  }
  return { destinations: [...destinations.values()], warnings };
}

/**
 * Render a canonical AGENT.md for one host.
 * The body is preserved byte-for-byte; only frontmatter is rewritten.
 */
export function renderAgent (source, hostId) {
  const host = AGENT_HOSTS[hostId];
  if (!host) throw new Error(`unsupported agent host: ${hostId}`);
  const fm = parseFrontmatter(source);
  if (!fm) throw new Error(`AGENT.md is missing YAML frontmatter (host: ${hostId})`);
  const name = fm.data.name;
  const description = fm.data.description;
  if (typeof name !== 'string' || !name.trim()) throw new Error('AGENT.md frontmatter is missing name');
  if (typeof description !== 'string' || !description.trim()) throw new Error('AGENT.md frontmatter is missing description');

  const lines = [];
  if (host.nameField) lines.push(`name: ${JSON.stringify(name)}`);
  lines.push(`description: ${JSON.stringify(description)}`);
  if (host.mode) lines.push(`mode: ${host.mode}`);
  const body = source.slice(fm.bodyStart);
  return `---\n${lines.join('\n')}\n---${body}`;
}
