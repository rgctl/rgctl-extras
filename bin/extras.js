#!/usr/bin/env node
/** `rgctl-extras` CLI: list, inspect, install, remove, verify, and apply packs. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findPack, listPacks, loadCatalog, packFiles } from '../lib/catalog.js';
import { adapterRows, loadRegistry } from '../lib/registry.js';
import { applyPack, exportPack } from '../lib/frameworks.js';
import { addPacks, removePacks, verifyInstalls } from '../lib/install.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'package.json'), 'utf8'));

const USAGE = `rgctl-extras ${PACKAGE.version} — community skills, DI/framework rules, and policies for rgctl

Usage:
  rgctl-extras list [--kind <kind>] [--tier <tier>] [--adapters]
  rgctl-extras search <query>
  rgctl-extras info <pack>
  rgctl-extras add <pack...> [--tools <ids|all>] [--global] [--dry-run] [--force]
      Skills default to core's adapters; agent packs default to claude,cursor.
  rgctl-extras remove <pack...> [--global] [--dry-run] [--force]
  rgctl-extras verify [--global]
  rgctl-extras frameworks list
  rgctl-extras frameworks export <pack> --out <dir> [--force]
  rgctl-extras frameworks apply <pack> --checkout <core-checkout> [--force]

Global options:
  --root <dir>        Repository root (default: current directory)
  -g, --global        Install into user-level agent directories
  --json              Machine-readable output on stdout
  --ignore-compat     Skip the minimum rgctl version check
  -h, --help          Show this help
  -V, --version       Show the version

Docs: https://github.com/rgctl/extras
`;

const VALUE_FLAGS = new Set(['tools', 'root', 'kind', 'tier', 'out', 'checkout']);
const BOOLEAN_FLAGS = new Set(['global', 'force', 'dry-run', 'json', 'ignore-compat', 'adapters', 'help', 'version']);

class CliError extends Error {
  constructor (message, code = 'error') {
    super(message);
    this.code = code;
  }
}

function parseArgv (argv) {
  const flags = {};
  const positionals = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') { positionals.push(...argv.slice(i + 1)); break; }
    if (arg === '-h') { flags.help = true; continue; }
    if (arg === '-V') { flags.version = true; continue; }
    if (arg === '-g') { flags.global = true; continue; }
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      const key = eq >= 0 ? arg.slice(2, eq) : arg.slice(2);
      if (VALUE_FLAGS.has(key)) {
        let value = eq >= 0 ? arg.slice(eq + 1) : argv[++i];
        if (value === undefined) throw new CliError(`--${key} requires a value`);
        flags[key] = value;
      } else if (BOOLEAN_FLAGS.has(key)) {
        if (eq >= 0) throw new CliError(`--${key} does not take a value`);
        flags[key] = true;
      } else {
        throw new CliError(`unknown option: ${arg}`);
      }
      continue;
    }
    if (arg.startsWith('-')) throw new CliError(`unknown option: ${arg}`);
    positionals.push(arg);
  }
  return { flags, positionals };
}

function out (flags, payload, human) {
  if (flags.json) {
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  } else if (human) {
    process.stdout.write(`${human}\n`);
  }
}

function fail (flags, command, error) {
  if (flags.json) {
    process.stdout.write(`${JSON.stringify({
      schema_version: 1,
      command,
      ok: false,
      error: { code: error.code ?? 'error', message: error.message }
    }, null, 2)}\n`);
  }
  process.stderr.write(`error: ${error.message}\n`);
  process.exit(1);
}

function pad (value, width) {
  const text = String(value);
  return text.length >= width ? text : text + ' '.repeat(width - text.length);
}

function commandList (flags) {
  if (flags.adapters) {
    const registry = loadRegistry();
    const rows = adapterRows(registry);
    const human = [`${pad('id', 16)} ${pad('local skills path', 42)} global skills path`,
      ...rows.map((row) => `${pad(row.id, 16)} ${pad(row.local, 42)} ${row.global}`)].join('\n');
    out(flags, { schema_version: 1, command: 'list', adapters: rows }, human);
    return;
  }
  const catalog = loadCatalog();
  const packs = listPacks(catalog, { kind: flags.kind, tier: flags.tier });
  const human = [
    `${pad('id', 30)} ${pad('kind', 16)} ${pad('tier', 10)} ${pad('version', 9)} summary`,
    ...packs.map((pack) => `${pad(pack.id, 30)} ${pad(pack.kind, 16)} ${pad(pack.tier, 10)} ${pad(pack.version, 9)} ${pack.summary}`)
  ].join('\n');
  out(flags, { schema_version: 1, command: 'list', packs }, human);
}

function commandSearch (flags, query) {
  if (!query) throw new CliError('search requires a query');
  const catalog = loadCatalog();
  const packs = listPacks(catalog, { query });
  const human = packs.length
    ? packs.map((pack) => `${pack.id}  ${pack.summary}`).join('\n')
    : `no packs matched "${query}"`;
  out(flags, { schema_version: 1, command: 'search', query, packs }, human);
}

function commandInfo (flags, id) {
  if (!id) throw new CliError('info requires a pack id');
  const catalog = loadCatalog();
  const pack = findPack(catalog, id);
  const lines = [
    `${pack.id} ${pack.version} (${pack.tier}, ${pack.kind})`,
    '',
    pack.summary,
    '',
    `min rgctl: ${pack.min_rgctl}`,
    `license:   ${pack.license}`,
    `tags:      ${(pack.tags ?? []).join(', ')}`,
    `files:     ${packFiles(pack).join(', ')}`
  ];
  if (pack.kind === 'skill') lines.push('', `install:   rgctl-extras add ${pack.id} --tools cursor,claude,codex,agents,antigravity`);
  else if (pack.kind === 'agent') lines.push('', `hosts:     ${(pack.hosts ?? []).join(', ')}`, `install:   rgctl-extras add ${pack.id} --tools claude,cursor,opencode,gemini`);
  else if (pack.kind === 'policy') lines.push('', `install:   rgctl-extras add ${pack.id}`, `use:       rgctl check --policy-file .rgctl-extras/policies/${pack.id}.json`);
  else if (pack.kind === 'framework-rules') lines.push('', `export:    rgctl-extras frameworks export ${pack.id} --out <dir>`, `apply:     rgctl-extras frameworks apply ${pack.id} --checkout <core-checkout>`);
  out(flags, { schema_version: 1, command: 'info', pack }, lines.join('\n'));
}

function addResultHuman (result) {
  const lines = [];
  for (const item of result.plan) {
    lines.push(`  ${result.dryRun ? `would ${item.status === 'unchanged' ? 'keep' : 'write'}` : item.status}  ${item.relPath}`);
  }
  for (const item of result.stale) {
    lines.push(`  ${result.dryRun ? 'would remove' : item.status}  ${item.file.path}`);
  }
  for (const warning of result.warnings) lines.push(`  warning: ${warning}`);
  lines.push('', `${result.dryRun ? 'dry run: no files written' : 'installed'} in ${result.base}`);
  if (!result.dryRun) {
    const policies = result.plan.filter((item) => item.pack.kind === 'policy');
    for (const item of policies) {
      lines.push(`use: rgctl check --policy-file ${item.relPath}`);
    }
  }
  return lines.join('\n');
}

function commandAdd (flags, ids) {
  if (ids.length === 0) throw new CliError('add requires at least one pack id');
  const catalog = loadCatalog();
  const result = addPacks({
    catalog,
    ids,
    tools: flags.tools,
    global: flags.global ?? false,
    root: flags.root ?? process.cwd(),
    force: flags.force ?? false,
    dryRun: flags['dry-run'] ?? false,
    ignoreCompat: flags['ignore-compat'] ?? false
  });
  const files = result.plan.map((item) => ({
    pack: item.pack.id,
    tool: item.tool,
    path: item.relPath,
    status: item.status
  })).concat(result.stale.map((item) => ({ pack: item.packId, tool: item.file.tool, path: item.file.path, status: item.status })));
  out(flags, {
    schema_version: 1,
    command: 'add',
    ok: true,
    dry_run: result.dryRun,
    root: result.base,
    warnings: result.warnings,
    files
  }, addResultHuman(result));
}

function commandRemove (flags, ids) {
  if (ids.length === 0) throw new CliError('remove requires at least one pack id');
  const result = removePacks({
    ids,
    global: flags.global ?? false,
    root: flags.root ?? process.cwd(),
    force: flags.force ?? false,
    dryRun: flags['dry-run'] ?? false
  });
  const files = result.targets.map((item) => ({ pack: item.id, path: item.file.path, status: item.status }));
  const human = [
    ...result.targets.map((item) => `  ${result.dryRun ? 'would delete' : item.status}  ${item.file.path}`),
    '',
    `${result.dryRun ? 'dry run: no files deleted' : 'removed'} in ${result.base}`
  ].join('\n');
  out(flags, { schema_version: 1, command: 'remove', ok: true, dry_run: result.dryRun, root: result.base, files }, human);
}

function commandVerify (flags) {
  const result = verifyInstalls({ global: flags.global ?? false, root: flags.root ?? process.cwd() });
  const human = [
    ...result.results.map((item) => `  ${pad(item.status, 10)} ${item.path}`),
    '',
    result.results.length === 0 ? `no packs installed in ${result.base}` : `${result.ok ? 'ok' : 'drift detected'} in ${result.base}`
  ].join('\n');
  out(flags, {
    schema_version: 1,
    command: 'verify',
    ok: result.ok,
    root: result.base,
    files: result.results
  }, human);
  if (!result.ok) process.exit(1);
}

function commandFrameworks (flags, args) {
  const [action, id] = args;
  const catalog = loadCatalog();
  if (!action || action === 'list') {
    const packs = listPacks(catalog, { kind: 'framework-rules' });
    const human = packs.map((pack) => `${pad(pack.id, 28)} ${pad(pack.language ?? '', 10)} ${pack.version}  ${pack.summary}`).join('\n');
    out(flags, { schema_version: 1, command: 'frameworks-list', packs }, human);
    return;
  }
  if (!id) throw new CliError(`frameworks ${action} requires a pack id`);
  if (action === 'export') {
    const result = exportPack({ catalog, id, out: flags.out ?? process.cwd(), force: flags.force ?? false, dryRun: flags['dry-run'] ?? false });
    out(flags, { schema_version: 1, command: 'frameworks-export', ok: true, pack: id, ...result }, `exported ${result.dest}`);
    return;
  }
  if (action === 'apply') {
    const result = applyPack({ catalog, id, checkout: flags.checkout, force: flags.force ?? false, dryRun: flags['dry-run'] ?? false });
    const human = [
      `${result.dryRun ? 'would write' : 'wrote'} ${result.dest}`,
      `${result.rules} rule(s) for language "${result.language}"`,
      '',
      `rebuild: ${result.rebuild}`
    ].join('\n');
    out(flags, { schema_version: 1, command: 'frameworks-apply', ok: true, pack: id, ...result }, human);
    return;
  }
  throw new CliError(`unknown frameworks action "${action}" (expected list, export, or apply)`);
}

function main () {
  const { flags, positionals } = parseArgv(process.argv.slice(2));
  if (flags.version) { process.stdout.write(`${PACKAGE.version}\n`); return; }
  if (flags.help || positionals.length === 0) { process.stdout.write(USAGE); return; }
  const [command, ...rest] = positionals;
  try {
    switch (command) {
      case 'list': commandList(flags); break;
      case 'search': commandSearch(flags, rest[0]); break;
      case 'info': commandInfo(flags, rest[0]); break;
      case 'add': commandAdd(flags, rest); break;
      case 'remove': commandRemove(flags, rest); break;
      case 'verify': commandVerify(flags); break;
      case 'frameworks': commandFrameworks(flags, rest); break;
      default: throw new CliError(`unknown command "${command}" (run "rgctl-extras --help")`);
    }
  } catch (error) {
    fail(flags, command, error);
  }
}

main();
