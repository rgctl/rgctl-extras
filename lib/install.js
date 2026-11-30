#!/usr/bin/env node
/** Install, remove, and verify extras packs. */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findPack, packFiles, readPackFile } from './catalog.js';
import { AGENT_HOST_IDS, renderAgent, resolveAgentHosts } from './agent-hosts.js';
import { loadRegistry, resolveAdapters } from './registry.js';
import { compareSemver, fromPosix, readManaged, sha256, stampManaged, toPosix } from './util.js';

export const LOCK_SCHEMA_VERSION = 1;

export function detectRgctlVersion () {
  try {
    const result = spawnSync('rgctl', ['--version'], { encoding: 'utf8' });
    if (result.error) return null;
    const match = /(\d+\.\d+\.\d+)/.exec(`${result.stdout ?? ''} ${result.stderr ?? ''}`);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

export function statePaths ({ global = false, root = process.cwd() } = {}) {
  const base = global ? os.homedir() : path.resolve(root);
  return {
    base,
    stateDir: path.join(base, '.rgctl-extras'),
    lockFile: path.join(base, '.rgctl-extras', 'extras.lock.json'),
    policyDir: path.join(base, '.rgctl-extras', 'policies')
  };
}

export function loadLock (lockFile) {
  if (!fs.existsSync(lockFile)) {
    return { schema_version: LOCK_SCHEMA_VERSION, packs: {} };
  }
  const lock = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
  if (lock.schema_version !== LOCK_SCHEMA_VERSION || typeof lock.packs !== 'object') {
    throw new Error(`${lockFile}: unsupported lockfile schema`);
  }
  return lock;
}

function saveLock (lockFile, lock) {
  fs.mkdirSync(path.dirname(lockFile), { recursive: true });
  fs.writeFileSync(lockFile, `${JSON.stringify(lock, null, 2)}\n`);
}

function checkCompatibility (pack, version, { ignoreCompat = false } = {}) {
  const warnings = [];
  if (ignoreCompat) return { warnings };
  if (!version) {
    warnings.push(`could not detect rgctl (is it on PATH?); skipping minimum version check for ${pack.id} >= ${pack.min_rgctl}`);
    return { warnings };
  }
  if (compareSemver(version, pack.min_rgctl) < 0) {
    throw new Error(
      `${pack.id} ${pack.version} requires rgctl >= ${pack.min_rgctl}, but ${version} is installed. ` +
      'Upgrade rgctl, or pass --ignore-compat to override the check.'
    );
  }
  return { warnings };
}

function classify (absPath, nextContent, lockedFile, force) {
  if (!fs.existsSync(absPath)) return 'created';
  const current = sha256(fs.readFileSync(absPath));
  const next = sha256(nextContent);
  if (current === next) return 'unchanged';
  if (lockedFile && current === lockedFile.sha256) return 'updated';
  return force ? 'overwritten' : 'modified';
}

function pruneEmptyDirs (base, startDir) {
  let current = startDir;
  while (toPosix(path.relative(base, current)).split('/').filter(Boolean).length > 1) {
    try {
      const entries = fs.readdirSync(current);
      if (entries.length > 0) return;
      fs.rmdirSync(current);
      current = path.dirname(current);
    } catch {
      return;
    }
  }
}

function ensurePackKind (pack) {
  if (pack.kind === 'framework-rules') {
    throw new Error(
      `"${pack.id}" is a framework-rules pack and cannot be installed into agent directories. ` +
      `Use "rgctl-extras frameworks export ${pack.id} --out <dir>" or "rgctl-extras frameworks apply ${pack.id} --checkout <path>".`
    );
  }
}

export function addPacks ({ catalog, ids, tools, global = false, root = process.cwd(), force = false, dryRun = false, ignoreCompat = false, rgctlVersion } = {}) {
  const packs = ids.map((id) => findPack(catalog, id));
  for (const pack of packs) ensurePackKind(pack);

  const version = rgctlVersion === undefined ? detectRgctlVersion() : rgctlVersion;
  const warnings = [];
  for (const pack of packs) warnings.push(...checkCompatibility(pack, version, { ignoreCompat }).warnings);

  const { base, lockFile, policyDir } = statePaths({ global, root });
  const lock = loadLock(lockFile);
  const registry = loadRegistry();
  const skillPacks = packs.filter((pack) => pack.kind === 'skill');
  const { destinations, warnings: adapterWarnings } = skillPacks.length
    ? resolveAdapters(registry, { tools, global })
    : { destinations: [], warnings: [] };
  warnings.push(...adapterWarnings);
  const agentPacks = packs.filter((pack) => pack.kind === 'agent');
  const { destinations: agentDestinations, warnings: agentWarnings } = agentPacks.length
    ? resolveAgentHosts({ tools, global })
    : { destinations: [], warnings: [] };
  warnings.push(...agentWarnings);

  const plan = [];
  for (const pack of packs) {
    const marker = `${pack.id}@${pack.version}`;
    if (pack.kind === 'skill') {
      for (const destination of destinations) {
        const dir = path.posix.join(destination.dir, pack.id);
        for (const rel of packFiles(pack)) {
          const source = readPackFile(pack, rel);
          const content = rel.endsWith('.md') ? Buffer.from(stampManaged(source.toString('utf8'), marker)) : source;
          plan.push({
            pack, tool: destination.id,
            relPath: path.posix.join(dir, rel),
            content,
            sourceSha: sha256(source)
          });
        }
      }
    } else if (pack.kind === 'agent') {
      const allowedHosts = new Set(pack.hosts ?? AGENT_HOST_IDS);
      const source = readPackFile(pack, 'AGENT.md');
      for (const destination of agentDestinations) {
        if (!allowedHosts.has(destination.id)) continue;
        const rendered = renderAgent(source.toString('utf8'), destination.id);
        plan.push({
          pack, tool: destination.id,
          relPath: path.posix.join(destination.dir, `${pack.id}.md`),
          content: Buffer.from(stampManaged(rendered, marker)),
          sourceSha: sha256(source)
        });
      }
    } else if (pack.kind === 'policy') {
      const rel = packFiles(pack)[0];
      const source = readPackFile(pack, rel);
      plan.push({
        pack, tool: 'policy',
        relPath: `.rgctl-extras/policies/${pack.id}.json`,
        content: source,
        sourceSha: sha256(source)
      });
    } else {
      throw new Error(`pack kind "${pack.kind}" is not supported by add`);
    }
  }

  for (const pack of agentPacks) {
    if (!plan.some((item) => item.pack.id === pack.id)) {
      throw new Error(`agent pack "${pack.id}" supports none of the selected hosts (${agentDestinations.map((d) => d.id).join(', ') || 'none'})`);
    }
  }

  for (const item of plan) {
    item.absPath = path.join(base, fromPosix(item.relPath));
    const previous = lock.packs[item.pack.id]?.files?.find((file) => file.path === item.relPath);
    item.status = classify(item.absPath, item.content, previous, force);
  }
  const blocked = plan.filter((item) => item.status === 'modified');
  if (blocked.length && !force) {
    const list = blocked.map((item) => `  ${item.relPath}`).join('\n');
    throw new Error(`refusing to overwrite modified files (use --force):\n${list}`);
  }

  if (dryRun) {
    return { base, lockFile, dryRun: true, plan, stale: [], warnings };
  }

  for (const item of plan) {
    fs.mkdirSync(path.dirname(item.absPath), { recursive: true });
    fs.writeFileSync(item.absPath, item.content);
  }

  for (const pack of packs) {
    const planned = plan.filter((item) => item.pack.id === pack.id).map((item) => ({
      path: item.relPath,
      tool: item.tool,
      sha256: sha256(item.content),
      source_sha256: item.sourceSha
    }));
    // `add` is additive: keep files installed for other hosts/adapters from a previous run.
    const previous = lock.packs[pack.id]?.files ?? [];
    const merged = [
      ...planned,
      ...previous.filter((file) => !planned.some((item) => item.path === file.path))
    ];
    if (merged.length === 0) {
      delete lock.packs[pack.id];
      continue;
    }
    lock.packs[pack.id] = {
      version: pack.version,
      kind: pack.kind,
      tier: pack.tier,
      installed_at: new Date().toISOString(),
      files: merged
    };
  }
  saveLock(lockFile, lock);
  if (plan.some((item) => item.pack.kind === 'policy')) fs.mkdirSync(policyDir, { recursive: true });
  return { base, lockFile, dryRun: false, plan, stale: [], warnings };
}

export function removePacks ({ ids, global = false, root = process.cwd(), force = false, dryRun = false } = {}) {
  const { base, lockFile } = statePaths({ global, root });
  const lock = loadLock(lockFile);
  const targets = [];
  for (const id of ids) {
    const entry = lock.packs[id];
    if (!entry) throw new Error(`pack "${id}" is not installed in ${base}`);
    for (const file of entry.files ?? []) {
      const absPath = path.join(base, fromPosix(file.path));
      let status = 'missing';
      if (fs.existsSync(absPath)) {
        status = sha256(fs.readFileSync(absPath)) === file.sha256 || force ? 'deleted' : 'modified';
      }
      targets.push({ id, file, absPath, status });
    }
  }
  const blocked = targets.filter((item) => item.status === 'modified');
  if (blocked.length && !force) {
    throw new Error(`refusing to delete modified files (use --force):\n${blocked.map((item) => `  ${item.file.path}`).join('\n')}`);
  }
  if (!dryRun) {
    for (const item of targets) {
      if (fs.existsSync(item.absPath)) {
        fs.rmSync(item.absPath, { force: true });
        pruneEmptyDirs(base, path.dirname(item.absPath));
      }
    }
    for (const id of ids) delete lock.packs[id];
    saveLock(lockFile, lock);
  }
  return { base, dryRun, ids, targets };
}

export function verifyInstalls ({ global = false, root = process.cwd() } = {}) {
  const { base, lockFile } = statePaths({ global, root });
  const lock = loadLock(lockFile);
  const results = [];
  for (const [id, entry] of Object.entries(lock.packs)) {
    for (const file of entry.files ?? []) {
      const absPath = path.join(base, fromPosix(file.path));
      let status = 'ok';
      if (!fs.existsSync(absPath)) status = 'missing';
      else if (sha256(fs.readFileSync(absPath)) !== file.sha256) status = 'modified';
      else if (file.path.endsWith('.md') && readManaged(fs.readFileSync(absPath, 'utf8')) !== `${id}@${entry.version}`) status = 'unmarked';
      results.push({ id, version: entry.version, path: file.path, status });
    }
  }
  return { base, lockFile, results, ok: results.every((item) => item.status === 'ok') };
}
