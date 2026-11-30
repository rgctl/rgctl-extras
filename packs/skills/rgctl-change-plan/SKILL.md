---
name: rgctl-change-plan
description: >-
  Turn a requested change into a bounded pre-edit plan: target symbols, callers,
  blast radius, DI seams, verification commands, and rollback. Use before modifying
  unfamiliar code, before a refactor, or when asked "what will this break?".
---

# rgctl-change-plan

## When to Use

- Before editing code you did not write.
- Before a rename, signature change, extraction, or dependency swap.
- When a reviewer asks for impact evidence rather than intuition.

## Prerequisites

- Repository root with `.rgctl/graph.snapshot.bin`.
- If the snapshot is missing: `rgctl -f json discover .` (use `--with-cfg` when you
  expect to slice data flow).
- If the index is stale: `rgctl -f json update .`.
- `jq` for projection.

## Steps

### 1. Capture the request and the current state

Write one sentence: "Change X in Y so that Z." Then:

```bash
rgctl -f json status | jq '{status, index_current, dirty_files, nodes, edges}'
git status --porcelain
```

Do not plan on top of a stale or dirty index without saying so.

### 2. Locate the symbols

Prefer an exact symbol when known:

```bash
rgctl -f json find <Symbol> --limit 20
rgctl -f json find <Symbol> --class <Class> --limit 20
```

Otherwise start from the files:

```bash
rgctl -f json find --file <path-fragment> --limit 50
```

Fill `TARGETS` with `qualified_name`, `file`, and `line` for each symbol that will move.

### 3. Measure callers and impact

For each target (cap the list at three):

```bash
rgctl -f json callers <name> --class <Class> --depth 2 --limit 50
rgctl -f json blast-radius '<Class>::<method>' --summary --depth 3
```

Record direct and transitive counts, the top impacted files, and the impact score.
If the symbol is overloaded or ambiguous, add `--file` or `--line`.

### 4. Inspect DI and integration seams

```bash
rgctl -f json relations --edge injects --limit 500 \
  | jq '.edges[] | select(.source.qualified_name | test("<Class>")) | {source: .source.qualified_name, target: .target.qualified_name, file: .source.file, line: .source.line}'
```

Repeat with `--edge calls`, `--edge overrides`, or `--edge implements` when the change
touches polymorphism, framework wiring, or an interface.

### 5. Sample the data flow (optional)

When a signature or variable changes and CFG/PDG is ready:

```bash
rgctl -f json slice <file> --line <line> --variable <name> --view pdg
```

If `capabilities.cfg_cpg.ready` is false, either re-index with
`rgctl -f json discover . --with-cfg` or mark data-flow evidence as unavailable.

### 6. Find the affected tests

```bash
rgctl -f json callers <name> --class <Class> --depth 2 --limit 100 \
  | jq -r '.callers[] | select(.file | test("(^|/)(src/test|tests?|__tests__|spec)/|(_test|_spec|Test|Tests)\\.(java|kt|ts|tsx|js|py|go|rs|cs)$")) | "\(.file):\(.line)\t\(.qualified_name)"'
```

If no callers land in tests, name the closest verification: build, lint, a focused
integration test, or a documented manual check.

### 7. Write `CHANGE_PLAN.md`

Required sections:

1. **Intent** — the one-sentence change.
2. **Targets** — symbol, file:line, why it moves.
3. **Callers and impact** — direct/transitive counts, top files, score, and depth used.
4. **Seams** — DI/injection, overrides, routes, or messaging touched.
5. **Risk** — `low` / `medium` / `high` with the evidence that justifies it.
6. **Plan** — ordered edits, each independently verifiable.
7. **Verification** — exact commands (build, focused tests, policy check).
8. **Rollback** — how to revert safely, including index refresh.

Risk rubric:

- `low`: one target, direct callers only, no public route, tests exist.
- `medium`: transitive impact, interface or DI change, partial test coverage.
- `high`: public route/API, cross-module or cross-service edges, no tests, or a
  high impact score on a hotspot.

## Rules

- This workflow is read-only. Do not edit source, run formatters, or commit.
- Bound every query; never paste full envelopes into chat.
- When evidence is missing (no CFG, stale index, no tests), say so explicitly and
  lower confidence rather than guessing.
- Never start a long-running server or watcher.
