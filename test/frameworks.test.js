import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { loadCatalog, readPackFile } from '../lib/catalog.js';
import { applyPack, exportPack } from '../lib/frameworks.js';
import { parseFrameworkToml } from '../lib/validate.js';
import { cleanup, tempDir } from './helpers.js';

const catalog = loadCatalog();

function fakeCheckout (root, toml = '') {
  const dir = path.join(root, 'crates/rgctl-plugin-helpers/frameworks');
  fs.mkdirSync(dir, { recursive: true });
  if (toml) fs.writeFileSync(path.join(dir, 'java.toml'), toml);
  return dir;
}

const CORE_TOML = `language = "java"

[[rules]]
id = "spring.controller.stereotype"
framework = "spring"
kind = "ConceptTagger"
annotations = ["RestController"]
tags = ["role:controller"]
vocab = "controller spring"
`;

test('export writes the exact pack TOML', () => {
  const root = tempDir();
  try {
    const pack = catalog.packs.find((entry) => entry.id === 'java-micronaut');
    const result = exportPack({ catalog, id: 'java-micronaut', out: root });
    assert.equal(result.language, 'java');
    assert.equal(
      fs.readFileSync(result.dest, 'utf8'),
      readPackFile(pack, pack.files[0].path).toString('utf8')
    );
  } finally {
    cleanup(root);
  }
});

test('export refuses to overwrite without --force', () => {
  const root = tempDir();
  try {
    exportPack({ catalog, id: 'java-micronaut', out: root });
    assert.throws(() => exportPack({ catalog, id: 'java-micronaut', out: root }), /already exists/);
    assert.doesNotThrow(() => exportPack({ catalog, id: 'java-micronaut', out: root, force: true }));
  } finally {
    cleanup(root);
  }
});

test('apply copies rules into a core checkout', () => {
  const root = tempDir();
  try {
    const frameworksDir = fakeCheckout(root, CORE_TOML);
    const result = applyPack({ catalog, id: 'dotnet-minimal-api', checkout: root });
    assert.equal(result.rules, 3);
    assert.equal(fs.existsSync(path.join(frameworksDir, 'dotnet-minimal-api.toml')), true);
    assert.match(result.rebuild, /cargo build/);
  } finally {
    cleanup(root);
  }
});

test('apply rejects a directory that is not a core checkout', () => {
  const root = tempDir();
  try {
    assert.throws(
      () => applyPack({ catalog, id: 'java-micronaut', checkout: root }),
      /does not look like an rgctl core checkout/
    );
  } finally {
    cleanup(root);
  }
});

test('apply detects rule id collisions with other core files', () => {
  const root = tempDir();
  try {
    const frameworksDir = fakeCheckout(root, CORE_TOML);
    fs.writeFileSync(path.join(frameworksDir, 'other.toml'), `language = "java"

[[rules]]
id = "micronaut.http.routes"
framework = "other"
kind = "ConceptTagger"
annotations = ["X"]
tags = ["role:endpoint"]
vocab = "x"
`);
    assert.throws(
      () => applyPack({ catalog, id: 'java-micronaut', checkout: root, force: true }),
      /rule id collision/
    );
  } finally {
    cleanup(root);
  }
});

test('apply can refresh its own previously applied file with --force', () => {
  const root = tempDir();
  try {
    fakeCheckout(root, CORE_TOML);
    applyPack({ catalog, id: 'java-micronaut', checkout: root });
    assert.doesNotThrow(() => applyPack({ catalog, id: 'java-micronaut', checkout: root, force: true }));
  } finally {
    cleanup(root);
  }
});

test('framework TOML validation rejects unknown kinds and missing fields', () => {
  const badKind = parseFrameworkToml(`language = "java"

[[rules]]
id = "x.bad"
framework = "x"
kind = "AnnotationInject"
annotations = ["X"]
tags = ["role:x"]
vocab = "x"
`);
  assert.ok(badKind.errors.some((error) => /unsupported kind/.test(error)));

  const missing = parseFrameworkToml(`language = "csharp"

[[rules]]
id = "x.route"
framework = "x"
kind = "RouteCall"
tags = ["role:endpoint"]
vocab = "x"
`);
  assert.ok(missing.errors.some((error) => /requires a non-empty router_callees/.test(error)));
});

test('framework TOML validation accepts every shipped pack', () => {
  const frameworks = catalog.packs.filter((pack) => pack.kind === 'framework-rules');
  assert.ok(frameworks.length >= 4);
  for (const pack of frameworks) {
    const text = readPackFile(pack, pack.files[0].path).toString('utf8');
    const parsed = parseFrameworkToml(text, { file: pack.files[0].path });
    assert.deepEqual(parsed.errors, [], `${pack.id}: ${parsed.errors.join('; ')}`);
    assert.equal(parsed.language, pack.language);
    assert.ok(parsed.rules.length > 0);
  }
});
