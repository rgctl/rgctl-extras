#!/usr/bin/env node
/** Pack manifest, skill, policy, and framework-rule validation (zero dependencies). */
import fs from 'node:fs';
import path from 'node:path';
import { isKebab, isSemver, listFiles, parseFrontmatter } from './util.js';
import { AGENT_HOST_IDS } from './agent-hosts.js';

export const PACK_KINDS = ['skill', 'agent', 'policy', 'framework-rules', 'template'];
export const PACK_TIERS = ['official', 'verified', 'community'];

export const FRAMEWORK_KINDS = [
  'RouteDecorator',
  'RouteCall',
  'FieldAnnotationInject',
  'CtorOrStereotypeInject',
  'ParamWrapperInject',
  'ParamCallInject',
  'ConceptTagger'
];

const FRAMEWORK_RULE_KEYS = new Set([
  'id', 'framework', 'kind', 'class_prefix_annotations', 'method_annotations',
  'annotations', 'call_callees', 'router_callees', 'wrapper_types',
  'provider_calls', 'target_symbols', 'tags', 'vocab', 'target_vocab'
]);

/** Fields that make a rule meaningful, grouped as alternatives (at least one non-empty). */
const FRAMEWORK_KIND_FIELDS = {
  RouteDecorator: ['class_prefix_annotations', 'method_annotations'],
  RouteCall: ['router_callees'],
  FieldAnnotationInject: ['annotations'],
  CtorOrStereotypeInject: ['annotations'],
  ParamWrapperInject: ['wrapper_types'],
  ParamCallInject: ['provider_calls'],
  ConceptTagger: ['annotations', 'call_callees']
};

const POLICY_KEYS = new Set([
  'forbidden_crossings', 'max_impact_nodes', 'centrality_alert_threshold',
  'node_domains', 'scope', 'temporal', 'size_limits'
]);

const POLICY_SCOPE_KEYS = new Set(['new_violations_only', 'fail_on_regression', 'strict_diff']);
const POLICY_TEMPORAL_KEYS = new Set([
  'effective_from', 'grace_period_days', 'severity_during_grace',
  'fail_existing_after_grace', 'violation_sla_days', 'enforce_sla',
  'sunset_date', 'sunset_warn_days'
]);
const POLICY_SIZE_KEYS = new Set(['max_changed_files', 'max_scoped_entities']);

const RGCTL_JSON_OK = /(?:^|\s)(?:-f\s+json|--format(?:=| )json)(?:\s|$)/;
const RGCTL_WHITELIST = /\brgctl\s+(?:--version|-V|install|help|completions|--list-agents)\b/;

/* ------------------------------------------------------------------ */
/* Minimal TOML reader for the framework rule subset                    */
/* ------------------------------------------------------------------ */

function stripTomlComment (line) {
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

function bracketBalance (text) {
  let balance = 0;
  let quote = null;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (ch === '\\') i += 1;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '[' || ch === '{') balance += 1;
    else if (ch === ']' || ch === '}') balance -= 1;
  }
  return balance;
}

function splitTopLevel (text, separator = ',') {
  const parts = [];
  let current = '';
  let depth = 0;
  let quote = null;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      current += ch;
      if (ch === '\\') {
        current += text[i + 1] ?? '';
        i += 1;
      } else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; current += ch; continue; }
    if (ch === '[' || ch === '{') depth += 1;
    if (ch === ']' || ch === '}') depth -= 1;
    if (ch === separator && depth === 0) {
      parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function parseScalar (raw) {
  const value = raw.trim();
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (/^-?\d+(?:\.\d+)?$/.test(value)) return Number(value);
  if (value.startsWith('"')) {
    try { return JSON.parse(value); } catch { throw new Error(`invalid string: ${value}`); }
  }
  if (value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1);
  throw new Error(`unsupported TOML value: ${value}`);
}

function parseInlineTable (raw) {
  const inner = raw.trim().replace(/^\{/, '').replace(/\}$/, '');
  const table = {};
  for (const part of splitTopLevel(inner)) {
    if (!part) continue;
    const eq = part.indexOf('=');
    if (eq < 0) throw new Error(`invalid inline table entry: ${part}`);
    const key = part.slice(0, eq).trim();
    table[key] = parseScalar(part.slice(eq + 1));
  }
  return table;
}

function parseValue (raw) {
  const value = raw.trim();
  if (value.startsWith('[')) {
    const inner = value.replace(/^\[/, '').replace(/\]$/, '');
    return splitTopLevel(inner).filter(Boolean).map((item) => (
      item.trim().startsWith('{') ? parseInlineTable(item) : parseScalar(item)
    ));
  }
  if (value.startsWith('{')) return parseInlineTable(value);
  return parseScalar(value);
}

/**
 * Parse a framework rule TOML file.
 * @returns {{language: string|null, rules: object[], errors: string[]}}
 */
export function parseFrameworkToml (text, { file = 'framework.toml' } = {}) {
  const errors = [];
  const rules = [];
  let language = null;
  let current = null;
  const lines = text.split(/\r?\n/);

  for (let i = 0; i < lines.length; i += 1) {
    const line = stripTomlComment(lines[i]).trim();
    if (!line) continue;
    if (line === '[[rules]]') {
      current = {};
      rules.push(current);
      continue;
    }
    if (!line.includes('=')) {
      errors.push(`${file}:${i + 1}: expected key = value`);
      continue;
    }
    const eq = line.indexOf('=');
    const key = line.slice(0, eq).trim();
    let valueText = line.slice(eq + 1);
    while (bracketBalance(valueText) > 0 && i + 1 < lines.length) {
      i += 1;
      valueText += `\n${stripTomlComment(lines[i])}`;
    }
    let value;
    try {
      value = parseValue(valueText);
    } catch (error) {
      errors.push(`${file}:${i + 1}: ${error.message}`);
      continue;
    }
    if (current) {
      current[key] = value;
    } else if (key === 'language') {
      if (typeof value !== 'string' || !value.trim()) errors.push(`${file}: language must be a non-empty string`);
      else language = value;
    } else {
      errors.push(`${file}: unknown top-level key "${key}" (only "language" is allowed)`);
    }
  }

  if (!language) errors.push(`${file}: missing top-level language = "<id>"`);
  if (rules.length === 0) errors.push(`${file}: no [[rules]] entries`);

  const seen = new Set();
  for (const [index, rule] of rules.entries()) {
    const label = rule.id ? `rule "${rule.id}"` : `rule #${index + 1}`;
    for (const key of Object.keys(rule)) {
      if (!FRAMEWORK_RULE_KEYS.has(key)) errors.push(`${file}: ${label}: unknown field "${key}"`);
    }
    if (typeof rule.id !== 'string' || !rule.id.trim()) errors.push(`${file}: ${label}: missing id`);
    else if (seen.has(rule.id)) errors.push(`${file}: ${label}: duplicate id`);
    else seen.add(rule.id);
    if (typeof rule.framework !== 'string' || !rule.framework.trim()) errors.push(`${file}: ${label}: missing framework`);
    if (!FRAMEWORK_KINDS.includes(rule.kind)) {
      errors.push(`${file}: ${label}: unsupported kind "${rule.kind}" (allowed: ${FRAMEWORK_KINDS.join(', ')})`);
      continue;
    }
    if (!Array.isArray(rule.tags) || rule.tags.length === 0) errors.push(`${file}: ${label}: tags must be a non-empty array`);
    if (rule.vocab !== undefined && typeof rule.vocab !== 'string') errors.push(`${file}: ${label}: vocab must be a string`);
    if (rule.target_vocab !== undefined && typeof rule.target_vocab !== 'string') errors.push(`${file}: ${label}: target_vocab must be a string`);

    const alternatives = FRAMEWORK_KIND_FIELDS[rule.kind];
    const hasRequired = alternatives.some((field) => Array.isArray(rule[field]) && rule[field].length > 0);
    if (!hasRequired) {
      errors.push(`${file}: ${label}: kind ${rule.kind} requires a non-empty ${alternatives.join(' or ')}`);
    }
    for (const field of ['class_prefix_annotations', 'annotations', 'call_callees', 'wrapper_types', 'provider_calls', 'target_symbols']) {
      if (rule[field] !== undefined && (!Array.isArray(rule[field]) || rule[field].some((v) => typeof v !== 'string'))) {
        errors.push(`${file}: ${label}: ${field} must be an array of strings`);
      }
    }
    for (const field of ['method_annotations', 'router_callees']) {
      if (rule[field] === undefined) continue;
      if (!Array.isArray(rule[field])) {
        errors.push(`${file}: ${label}: ${field} must be an array of tables`);
        continue;
      }
      for (const [n, entry] of rule[field].entries()) {
        if (!entry || typeof entry !== 'object' || typeof entry.name !== 'string' || !entry.name.trim()) {
          errors.push(`${file}: ${label}: ${field}[${n}] must be an inline table with a name`);
        }
      }
    }
  }

  return { language, rules, errors };
}

/* ------------------------------------------------------------------ */
/* Pack-level validation                                                */
/* ------------------------------------------------------------------ */

export function validateManifest (manifest, { dir }) {
  const errors = [];
  const where = dir ? `${dir}: ` : '';
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    return { errors: [`${where}pack.json must contain a JSON object`] };
  }
  if (!isKebab(manifest.id)) errors.push(`${where}id must be kebab-case`);
  if (!PACK_KINDS.includes(manifest.kind)) errors.push(`${where}kind must be one of ${PACK_KINDS.join(', ')}`);
  if (!isSemver(manifest.version)) errors.push(`${where}version must be semver (x.y.z)`);
  if (!PACK_TIERS.includes(manifest.tier)) errors.push(`${where}tier must be one of ${PACK_TIERS.join(', ')}`);
  if (typeof manifest.summary !== 'string' || !manifest.summary.trim()) errors.push(`${where}summary must be a non-empty string`);
  if (typeof manifest.min_rgctl !== 'string' || !/^\d+\.\d+\.\d+/.test(manifest.min_rgctl)) errors.push(`${where}min_rgctl must be a version like 0.4.9`);
  if (typeof manifest.license !== 'string' || !manifest.license.trim()) errors.push(`${where}license must be a non-empty string`);
  if (!Array.isArray(manifest.tags) || manifest.tags.length === 0 || manifest.tags.some((t) => typeof t !== 'string')) {
    errors.push(`${where}tags must be a non-empty array of strings`);
  }
  if (manifest.rgctl_schema !== undefined && !Number.isInteger(manifest.rgctl_schema)) errors.push(`${where}rgctl_schema must be an integer`);
  if (manifest.network !== undefined && manifest.network !== false) errors.push(`${where}network must be false in v1`);
  if (manifest.tools !== undefined && (!Array.isArray(manifest.tools) || manifest.tools.some((t) => typeof t !== 'string'))) {
    errors.push(`${where}tools must be an array of adapter ids`);
  }
  if (manifest.kind === 'framework-rules' && (typeof manifest.language !== 'string' || !manifest.language.trim())) {
    errors.push(`${where}language is required for framework-rules packs`);
  }
  if (manifest.hosts !== undefined && manifest.kind !== 'agent') {
    errors.push(`${where}hosts is only valid for agent packs`);
  }
  if (manifest.hosts !== undefined) {
    if (!Array.isArray(manifest.hosts) || manifest.hosts.length === 0) {
      errors.push(`${where}hosts must be a non-empty array of agent host ids`);
    } else {
      for (const host of manifest.hosts) {
        if (!AGENT_HOST_IDS.includes(host)) errors.push(`${where}unknown agent host "${host}" (allowed: ${AGENT_HOST_IDS.join(', ')})`);
      }
    }
  }
  return { errors };
}

function checkMarkdownContract (dir, label, text) {
  const errors = [];
  const fm = parseFrontmatter(text);
  if (!fm) {
    errors.push(`${dir}: ${label} must start with YAML frontmatter`);
    return errors;
  }
  for (const key of ['name', 'description']) {
    if (typeof fm.data[key] !== 'string' || !fm.data[key].trim()) errors.push(`${dir}: ${label} frontmatter is missing "${key}"`);
  }
  if (fm.data['extras-managed'] !== undefined) {
    errors.push(`${dir}: source ${label} must not contain an extras-managed marker (the installer adds it)`);
  }
  if (text.includes('rgctl serve')) errors.push(`${dir}: ${label} must not require rgctl serve or a long-running server`);
  let graphCommands = 0;
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (!/\brgctl\s/.test(line) || line.trim().startsWith('#')) continue;
    if (RGCTL_WHITELIST.test(line)) continue;
    if (RGCTL_JSON_OK.test(line)) { graphCommands += 1; continue; }
    errors.push(`${dir}: ${label}:${index + 1}: rgctl graph commands must use -f json: ${line.trim()}`);
  }
  if (graphCommands === 0) errors.push(`${dir}: ${label} must document at least one "rgctl -f json" command`);
  return errors;
}

export function validateSkillPack (dir, manifest) {
  const errors = [];
  const files = listFiles(dir);
  if (!files.includes('SKILL.md')) {
    errors.push(`${dir}: skill pack must contain SKILL.md at its root`);
    return { errors };
  }
  const text = fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8');
  const fm = parseFrontmatter(text);
  errors.push(...checkMarkdownContract(dir, 'SKILL.md', text));
  if (fm && fm.data.name && fm.data.name !== manifest.id) {
    errors.push(`${dir}: SKILL.md name "${fm.data.name}" must equal pack id "${manifest.id}"`);
  }
  return { errors };
}

export function validateAgentPack (dir, manifest) {
  const errors = [];
  const files = listFiles(dir).filter((rel) => rel !== 'pack.json');
  if (files.length !== 1 || files[0] !== 'AGENT.md') {
    errors.push(`${dir}: agent pack must contain exactly one AGENT.md at its root`);
    return { errors };
  }
  const text = fs.readFileSync(path.join(dir, 'AGENT.md'), 'utf8');
  const fm = parseFrontmatter(text);
  errors.push(...checkMarkdownContract(dir, 'AGENT.md', text));
  if (!fm) return { errors };
  if (fm.data.name && fm.data.name !== manifest.id) {
    errors.push(`${dir}: AGENT.md name "${fm.data.name}" must equal pack id "${manifest.id}"`);
  }
  const body = text.slice(fm.bodyStart);
  for (const heading of ['## Graph Protocol', '## Output', '## Write Scope']) {
    if (!body.includes(heading)) errors.push(`${dir}: AGENT.md must include a "${heading}" section`);
  }
  return { errors };
}

export function validatePolicyPack (dir) {
  const errors = [];
  const files = listFiles(dir).filter((f) => f !== 'pack.json');
  const jsonFiles = files.filter((f) => f.endsWith('.json'));
  if (jsonFiles.length !== 1) {
    errors.push(`${dir}: policy pack must contain exactly one JSON file (found ${jsonFiles.length})`);
    return { errors };
  }
  let policy;
  try {
    policy = JSON.parse(fs.readFileSync(path.join(dir, jsonFiles[0]), 'utf8'));
  } catch (error) {
    return { errors: [`${dir}: invalid JSON in ${jsonFiles[0]}: ${error.message}`] };
  }
  if (!policy || typeof policy !== 'object' || Array.isArray(policy)) {
    return { errors: [`${dir}: policy must be a JSON object`] };
  }
  for (const key of Object.keys(policy)) {
    if (!POLICY_KEYS.has(key)) errors.push(`${dir}: unknown policy key "${key}"`);
  }
  if (policy.forbidden_crossings !== undefined) {
    if (!Array.isArray(policy.forbidden_crossings) || policy.forbidden_crossings.some((pair) => (
      !Array.isArray(pair) || pair.length !== 2 || pair.some((v) => typeof v !== 'string')
    ))) errors.push(`${dir}: forbidden_crossings must be an array of [from, to] string pairs`);
  }
  for (const key of ['max_impact_nodes']) {
    if (policy[key] !== undefined && !Number.isInteger(policy[key])) errors.push(`${dir}: ${key} must be an integer`);
  }
  if (policy.centrality_alert_threshold !== undefined && typeof policy.centrality_alert_threshold !== 'number') {
    errors.push(`${dir}: centrality_alert_threshold must be a number`);
  }
  if (policy.node_domains !== undefined && (typeof policy.node_domains !== 'object' || Array.isArray(policy.node_domains))) {
    errors.push(`${dir}: node_domains must be an object`);
  }
  const nested = [['scope', POLICY_SCOPE_KEYS], ['temporal', POLICY_TEMPORAL_KEYS], ['size_limits', POLICY_SIZE_KEYS]];
  for (const [key, allowed] of nested) {
    if (policy[key] === undefined) continue;
    if (!policy[key] || typeof policy[key] !== 'object' || Array.isArray(policy[key])) {
      errors.push(`${dir}: ${key} must be an object`);
      continue;
    }
    for (const nestedKey of Object.keys(policy[key])) {
      if (!allowed.has(nestedKey)) errors.push(`${dir}: unknown ${key} key "${nestedKey}"`);
    }
  }
  return { errors, policy, file: jsonFiles[0] };
}

export function validateFrameworkPack (dir, manifest) {
  const errors = [];
  const files = listFiles(dir).filter((f) => f !== 'pack.json');
  const tomlFiles = files.filter((f) => f.endsWith('.toml'));
  if (tomlFiles.length !== 1) {
    errors.push(`${dir}: framework-rules pack must contain exactly one TOML file (found ${tomlFiles.length})`);
    return { errors };
  }
  const text = fs.readFileSync(path.join(dir, tomlFiles[0]), 'utf8');
  const parsed = parseFrameworkToml(text, { file: tomlFiles[0] });
  errors.push(...parsed.errors.map((error) => `${dir}: ${error}`));
  if (parsed.language && manifest.language && parsed.language !== manifest.language) {
    errors.push(`${dir}: TOML language "${parsed.language}" must match pack.json language "${manifest.language}"`);
  }
  return { errors, parsed, file: tomlFiles[0] };
}

/** Validate one pack directory. */
export function validatePack (dir) {
  const manifestPath = path.join(dir, 'pack.json');
  if (!fs.existsSync(manifestPath)) return { errors: [`${dir}: missing pack.json`] };
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (error) {
    return { errors: [`${dir}: invalid pack.json: ${error.message}`] };
  }
  const { errors } = validateManifest(manifest, { dir });
  let detail = {};
  if (errors.length === 0) {
    if (manifest.kind === 'skill') detail = validateSkillPack(dir, manifest);
    else if (manifest.kind === 'agent') detail = validateAgentPack(dir, manifest);
    else if (manifest.kind === 'policy') detail = validatePolicyPack(dir);
    else if (manifest.kind === 'framework-rules') detail = validateFrameworkPack(dir, manifest);
    errors.push(...(detail.errors ?? []));
  }
  return { manifest, errors, detail };
}
