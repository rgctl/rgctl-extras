# Authoring packs

A pack is one directory under `packs/<kind>/<id>/` containing `pack.json` plus its content.
`catalog.json` is generated — never edit it by hand.

## Layout

```
packs/skills/rgctl-onboard/
├── pack.json
└── SKILL.md
packs/frameworks/java-micronaut/
├── pack.json
└── java-micronaut.toml
packs/policies/impact-budgets/
├── pack.json
└── impact-budgets.json
packs/agents/rgctl-perf-engineer/
├── pack.json
└── AGENT.md
```

Skill packs may include extra files (`references/*.md`, examples) — every file is installed
under the owning skill directory.

## `pack.json`

| Field | Required | Notes |
|---|---|---|
| `id` | yes | kebab-case, unique; skill `name` must match |
| `kind` | yes | `skill`, `agent`, `policy`, `framework-rules`, `template` |
| `version` | yes | semver |
| `tier` | yes | `official`, `verified`, `community` |
| `summary` | yes | one line, ≤ 140 chars |
| `description` | no | longer catalog description |
| `min_rgctl` | yes | installs are refused below this version |
| `rgctl_schema` | no | defaults to 1 |
| `license` | yes | SPDX identifier |
| `tags` | yes | non-empty list |
| `tools` | no | adapter subset; omitted means all |
| `language` | framework-rules only | must equal the TOML `language` |
| `hosts` | agent only | subset of `claude`, `cursor`, `opencode`, `gemini`; omitted means all |
| `network` | no | must be `false` in v1 |

Schema: [`schema/pack.schema.json`](../schema/pack.schema.json).

## Skill packs

`SKILL.md` starts with YAML frontmatter:

```yaml
---
name: rgctl-example
description: >-
  One or two sentences describing when to use this skill. Include trigger phrases.
---
```

Rules enforced by `npm run validate`:

- `name` and `description` are present; `name` equals the pack id.
- The source file does **not** contain `extras-managed` (the installer stamps it).
- Every line that invokes `rgctl` with a graph command includes `-f json`
  (`rgctl --version`, `rgctl install`, `rgctl help`, `rgctl completions` are exempt).
- The skill documents at least one `rgctl -f json` command.
- No `rgctl serve` requirement or long-running server.

Write skills that are:

- **Reproducible:** every claim maps to a command and a `file:line` result.
- **Bounded:** explicit `--limit`, small `--depth`, `jq` projection.
- **Host-neutral:** one `SKILL.md`; no IDE-specific variants.
- **Read-only unless stated:** most analysis skills must not edit source.
- **Offline:** work with an existing `.rgctl/` snapshot and no network.

## Agent packs

An agent pack is a **subagent** definition: isolated context, focused system prompt, and a
compact result. It contains exactly one `AGENT.md`:

```yaml
---
name: rgctl-perf-engineer
description: >-
  Performance engineering specialist ... Use proactively when ...
---

# rgctl-perf-engineer

## Role
## When to Use
## Graph Protocol
## Workflow
## Output
## Write Scope
```

Rules enforced by `npm run validate`:

- `name` equals the pack id; `description` names concrete delegation triggers.
- `AGENT.md` includes `## Graph Protocol`, `## Output`, and `## Write Scope`.
- Graph commands use `-f json`; no `rgctl serve`; no source `extras-managed` marker.
- The pack declares an output artifact and a write scope.
- The pack contains no extra files (v1).

The installer renders host-specific frontmatter and preserves the body byte-for-byte:

| Host | Frontmatter |
|---|---|
| Claude, Cursor, Gemini | `name`, `description` |
| OpenCode | `description`, `mode: subagent` |

Models and tool lists are omitted intentionally: they differ per host and inheritance is the
portable default.

Write scope is instruction-level, not a security boundary. Read-only agents may write one named
report; generators may write only their docs/test directories; the refactorer must produce a plan
and verify each batch.

## Framework rule packs

One TOML file using core's declarative schema:

```toml
language = "java"

[[rules]]
id = "micronaut.http.routes"
framework = "micronaut"
kind = "RouteDecorator"
class_prefix_annotations = ["Controller"]
method_annotations = [
  { name = "Get", method = "GET" },
  { name = "Post", method = "POST" },
]
tags = ["role:endpoint", "protocol:http"]
vocab = "endpoint route micronaut"
```

Allowed `kind` values and required fields:

| Kind | Required (at least one) |
|---|---|
| `RouteDecorator` | `class_prefix_annotations`, `method_annotations` |
| `RouteCall` | `router_callees` |
| `FieldAnnotationInject` | `annotations` |
| `CtorOrStereotypeInject` | `annotations` |
| `ParamWrapperInject` | `wrapper_types` |
| `ParamCallInject` | `provider_calls` |
| `ConceptTagger` | `annotations`, `call_callees` |

Rules:

- Rule ids are unique within a pack; `language` must match `pack.json`.
- `tags` must be non-empty; `vocab` / `target_vocab` are strings.
- Rules are **additive**. Do not re-declare annotations core already handles (for example a
  bare `@Inject` or `@Autowired` field rule) — duplicate rules produce duplicate `Injects`
  edges and misleading impact results.
- Rules take effect only after core is rebuilt:

```bash
node bin/extras.js frameworks export <id> --out ./frameworks
node bin/extras.js frameworks apply <id> --checkout ../rgctl
```

`apply` checks the checkout layout, rejects rule-id collisions, and prints the rebuild command.

## Policy packs

Exactly one JSON file with core's policy keys: `forbidden_crossings`, `max_impact_nodes`,
`centrality_alert_threshold`, `node_domains`, `scope`, `temporal`, `size_limits`.
Unknown keys fail validation. Presets must be safe defaults, with numbers that can be tuned.

## Build and test

```bash
node scripts/validate-packs.js
node scripts/build-catalog.js
node --test
```

`catalog.json` is deterministic: sorted by id, files sorted, SHA-256 per file. CI runs
`node scripts/build-catalog.js --check`.

## Review checklist

- [ ] `npm run validate`, `npm run catalog:check`, and `npm test` pass.
- [ ] Frontmatter description names concrete triggers.
- [ ] Commands use `-f json`, bounded limits, and no server/network.
- [ ] Findings include `file:line` evidence and confidence labels.
- [ ] No destructive commands or secret handling.
- [ ] Framework rules are additive, unique, and documented with a known-good example.
- [ ] Policy numbers are explained and overridable.
- [ ] Agent packs include the graph protocol, output artifact, and write scope.
- [ ] Agent descriptions name concrete triggers and say when not to delegate.
- [ ] Security checklist completed (`docs/security-checklist.md`).
