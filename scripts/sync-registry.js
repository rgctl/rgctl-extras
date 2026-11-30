#!/usr/bin/env node
/**
 * Regenerate lib/registry.json from the rgctl core agent adapter registry.
 *
 * Usage:
 *   node scripts/sync-registry.js --from <core-checkout-or-registry.toml>
 *
 * The parser intentionally supports only the key/value subset used by
 * agent-pack/agents/registry.toml so the extras package stays dependency-free.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_OUT = path.join(HERE, '..', 'lib', 'registry.json');

function usage (message) {
  if (message) console.error(`error: ${message}`);
  console.error('usage: node scripts/sync-registry.js --from <core-checkout|registry.toml> [--out <file>]');
}

function parseArgs (argv) {
  const args = { from: null, out: DEFAULT_OUT };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--from') args.from = argv[++i];
    else if (arg === '--out') args.out = argv[++i];
    else if (arg === '--help' || arg === '-h') { usage(); process.exit(0); }
    else { usage(`unknown argument: ${arg}`); process.exit(2); }
  }
  return args;
}

function resolveRegistryPath (input) {
  if (!input) {
    for (const candidate of ['../rbuilder', '../rgctl', '..']) {
      const p = path.join(HERE, candidate, 'agent-pack', 'agents', 'registry.toml');
      if (fs.existsSync(p)) return p;
    }
    usage('--from is required (could not auto-detect a core checkout)');
    process.exit(2);
  }
  const stat = fs.statSync(input, { throwIfNoEntry: false });
  if (!stat) {
    console.error(`error: path not found: ${input}`);
    process.exit(2);
  }
  if (stat.isDirectory()) {
    const p = path.join(input, 'agent-pack', 'agents', 'registry.toml');
    if (!fs.existsSync(p)) {
      console.error(`error: ${input} does not look like a core checkout (missing agent-pack/agents/registry.toml)`);
      process.exit(2);
    }
    return p;
  }
  return input;
}

/** Strip a trailing `#` comment while respecting quotes. */
function stripComment (line) {
  let quote = null;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quote) {
      if (ch === '\\') i += 1;
      else if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '#') {
      return line.slice(0, i);
    }
  }
  return line;
}

function parseValue (raw, lineNo) {
  const value = raw.trim();
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (value.startsWith('"')) {
    try { return JSON.parse(value); } catch { throw new Error(`line ${lineNo}: invalid quoted string`); }
  }
  if (value.startsWith("'")) {
    if (!value.endsWith("'") || value.length < 2) throw new Error(`line ${lineNo}: invalid literal string`);
    return value.slice(1, -1);
  }
  if (/^-?\d+$/.test(value)) return Number(value);
  throw new Error(`line ${lineNo}: unsupported value: ${value}`);
}

function parseRegistry (text) {
  const agents = [];
  let current = null;
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = stripComment(lines[i]).trim();
    if (!line) continue;
    if (line === '[[agent]]') {
      current = {};
      agents.push(current);
      continue;
    }
    if (!current) continue;
    const eq = line.indexOf('=');
    if (eq < 0) throw new Error(`line ${i + 1}: expected key = value`);
    const key = line.slice(0, eq).trim();
    const value = parseValue(line.slice(eq + 1), i + 1);
    current[key] = value;
  }
  return agents;
}

const REQUIRED = ['id', 'agent_dir', 'skills_subdir'];
const KNOWN = new Set([
  'id', 'agent_dir', 'skills_subdir', 'commands_subdir', 'command_style',
  'command_extension', 'invoke_prefix', 'commands_enabled', 'supports_global',
  'global_skills', 'global_commands'
]);

function normalize (agents, source) {
  const seen = new Set();
  const out = agents.map((agent) => {
    for (const key of REQUIRED) {
      if (typeof agent[key] !== 'string' || agent[key].trim() === '') {
        throw new Error(`agent ${agent.id ?? '<unknown>'} is missing required field ${key}`);
      }
    }
    for (const key of Object.keys(agent)) {
      if (!KNOWN.has(key)) throw new Error(`agent ${agent.id}: unsupported field ${key}`);
    }
    if (seen.has(agent.id)) throw new Error(`duplicate agent id: ${agent.id}`);
    seen.add(agent.id);
    const normalized = {
      id: agent.id,
      agent_dir: agent.agent_dir,
      skills_subdir: agent.skills_subdir,
      commands_subdir: agent.commands_subdir ?? '',
      command_style: agent.command_style ?? '',
      command_extension: agent.command_extension ?? 'md',
      invoke_prefix: agent.invoke_prefix ?? '',
      commands_enabled: agent.commands_enabled ?? false,
      supports_global: agent.supports_global ?? false,
      global_skills: agent.global_skills ?? '',
      global_commands: agent.global_commands ?? ''
    };
    return normalized;
  });
  out.sort((a, b) => a.id.localeCompare(b.id));
  return {
    schema_version: 1,
    source,
    generator: 'rgctl-extras/scripts/sync-registry.js',
    agents: out
  };
}

function main () {
  const args = parseArgs(process.argv.slice(2));
  const registryPath = resolveRegistryPath(args.from);
  const text = fs.readFileSync(registryPath, 'utf8');
  const agents = parseRegistry(text);
  if (agents.length === 0) throw new Error('no [[agent]] entries found');
  const registry = normalize(agents, path.relative(path.join(HERE, '..'), registryPath).split(path.sep).join('/'));
  fs.mkdirSync(path.dirname(args.out), { recursive: true });
  fs.writeFileSync(args.out, `${JSON.stringify(registry, null, 2)}\n`);
  console.log(`wrote ${args.out} (${registry.agents.length} adapters)`);
}

try {
  main();
} catch (error) {
  console.error(`error: ${error.message}`);
  process.exit(1);
}
