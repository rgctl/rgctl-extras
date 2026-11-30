---
name: rgctl-onboard
description: >-
  Produce a 10-minute architecture brief for an unfamiliar repository: readiness,
  language/type inventory, communities, hotspots, entry points, and the call paths
  worth reading first. Use when joining a new codebase, onboarding a teammate, or
  asking "where do I start?".
---

# rgctl-onboard

## When to Use

- You are new to a repository and need a map before touching code.
- A teammate asks for a system overview, a reading order, or "what are the risky parts?".
- You need a written artifact to hand to a reviewer or an agent.

## Prerequisites

- Work from the repository root (`REPO_PATH`, default `.`).
- A graph snapshot at `.rgctl/graph.snapshot.bin`. If `status` reports `missing`, index once:
  `rgctl -f json discover .` (add `--with-cfg` if later steps need slicing or CFG/PDG).
- `jq` for projecting large JSON envelopes.
- Keep every query bounded: `--limit`, small `--depth`. Do not paste full envelopes into chat.

## Steps

### 1. Confirm readiness

```bash
rgctl -f json status | jq '{status, nodes, edges, index_current, dirty_files, capabilities}'
```

Stop and re-index (`rgctl -f json discover .`) when `status` is not `ok`. If
`index_current` is false, refresh incrementally: `rgctl -f json update .`.

### 2. Measure the system

```bash
rgctl -f json inventory --by type --limit 30
rgctl -f json inventory --by lang --limit 30
rgctl -f json inventory --by file --limit 20
```

Record the dominant languages, the function/class counts, and the largest files.
Do not infer runtime behavior from counts alone.

### 3. Find the natural modules

```bash
rgctl -f json communities list | jq '.communities[:12] | map({label, member_count})'
```

Communities are structural clusters, not business domains. Name each cluster only
when a symbol in it makes the intent obvious; otherwise keep the heuristic label.

### 4. Identify load-bearing code

```bash
rgctl -f json metrics --pagerank --communities \
  | jq '.pagerank.top[:15] | map({name, kind, qualified_name, file_path, pagerank})'
```

Pick at most five hotspots. A hotspot is a candidate for careful reading, not a
defect by itself.

### 5. Find entry points

```bash
rgctl -f json relations --edge exposesroute --limit 40 \
  | jq '.edges[] | {source: .source.qualified_name, route: .target.qualified_name, file: .source.file, line: .source.line}'
rgctl -f json find main --exact --limit 20
```

For services without HTTP routes, look for listener/handler annotations
(`KafkaListener`, `JmsListener`, `RabbitListener`, `Scheduled`) with
`rgctl -f json find --annotation KafkaListener --limit 20` and repeat per framework.

### 6. Read the top call paths

For each hotspot, collect direct callers and impact:

```bash
rgctl -f json callers <name> --class <Class> --depth 2 --limit 20
rgctl -f json blast-radius '<Class>::<method>' --summary --depth 3
```

Use `--file` or `--line` when the symbol name is ambiguous. Prefer `<Class>::<method>`
over a package-qualified name in `blast-radius`.

### 7. Write `ARCHITECTURE_BRIEF.md`

Use these sections, each backed by `file:line` evidence:

1. **What this repository appears to do** — one paragraph, bounded to what the graph shows.
2. **System shape** — languages, top-level modules, counts, largest files.
3. **Clusters** — top communities with representative symbols.
4. **Entry points** — routes and main/listener functions.
5. **Hotspots** — PageRank leaders with callers count and impact score.
6. **Read-first paths** — an ordered list of 3–5 call paths to read.
7. **Unknowns and risks** — stale index, missing CFG, empty communities, unindexed generated code.
8. **Suggested first tasks** — small, verifiable next steps (add a test, document a boundary).

## Rules

- Read-only: do not edit source files, run formatters, or change the index beyond the
  explicit `discover`/`update` prerequisite.
- Every claim must cite a file and line from the JSON output.
- Never start a long-running server or watcher for this workflow.
- Stop and report when the snapshot is stale rather than presenting stale findings.
