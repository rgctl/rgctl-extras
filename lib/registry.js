#!/usr/bin/env node
/** Agent adapter resolution for the extras installer. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export const DEFAULT_TOOLS = ['cursor', 'claude', 'codex', 'agents', 'antigravity'];

export function loadRegistry () {
  const file = path.join(HERE, 'registry.json');
  const registry = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(registry.agents) || registry.agents.length === 0) {
    throw new Error(`invalid adapter registry: ${file}`);
  }
  return registry;
}

function skillPathFor (agent, global) {
  if (global) return agent.global_skills || null;
  return path.posix.join(agent.agent_dir, agent.skills_subdir);
}

/**
 * Resolve `--tools` into unique install destinations.
 * @returns {{destinations: {id: string, dir: string}[], warnings: string[]}}
 */
export function resolveAdapters (registry, { tools, global = false } = {}) {
  const byId = new Map(registry.agents.map((agent) => [agent.id, agent]));
  const warnings = [];
  let requested;
  if (tools === undefined || tools === null) {
    requested = DEFAULT_TOOLS.filter((id) => byId.has(id));
  } else {
    const list = Array.isArray(tools) ? tools : String(tools).split(',');
    const cleaned = list.map((id) => id.trim()).filter(Boolean);
    if (cleaned.includes('all')) requested = [...byId.keys()];
    else requested = cleaned;
  }

  const destinations = new Map();
  for (const id of requested) {
    const agent = byId.get(id);
    if (!agent) {
      warnings.push(`unknown agent id "${id}" (run "rgctl-extras list --adapters" to see known ids)`);
      continue;
    }
    if (global && !agent.supports_global) {
      throw new Error(`agent "${id}" does not support --global installs`);
    }
    const dir = skillPathFor(agent, global);
    if (!dir) {
      throw new Error(`agent "${id}" does not declare a ${global ? 'global ' : ''}skills path`);
    }
    if (!destinations.has(dir)) destinations.set(dir, { id, dir });
  }

  if (destinations.size === 0) {
    throw new Error('no valid agent ids selected (use --tools all or see list --adapters)');
  }
  return { destinations: [...destinations.values()], warnings };
}

/** Print the adapter table for `list --adapters`. */
export function adapterRows (registry) {
  return registry.agents.map((agent) => ({
    id: agent.id,
    local: path.posix.join(agent.agent_dir, agent.skills_subdir),
    global: agent.global_skills || '-'
  }));
}
