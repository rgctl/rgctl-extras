---
name: rgctl-di-audit
description: >-
  Audit dependency-injection usage from the code graph: field injection, constructor
  coverage, controller-to-repository layering, circular Injects edges, and service
  locator calls, each with file:line evidence. Use during architecture review or before
  a DI refactor. Read-only.
---

# rgctl-di-audit

## When to Use

- Reviewing whether a codebase uses field injection, constructor injection, or a mix.
- Checking layering: controllers should not inject repositories directly.
- Looking for circular bean dependencies or service-locator access.
- Validating that a framework's DI is actually detected before trusting `Injects` edges.

## Prerequisites

- Repository root with `.rgctl/graph.snapshot.bin`.
- The framework must be tagged by core extraction. Check with:

```bash
rgctl -f json find --type class --limit 1 >/dev/null && \
rgctl -f json relations --edge injects --limit 10
```

If `edges` is empty, the framework is not covered by core's framework catalog. Export
the matching rule pack (for example Micronaut, Quarkus, Guice/Dagger, or .NET Minimal
APIs) and rebuild `rgctl` before trusting this audit:

```bash
npx @rgctl/extras frameworks export java-micronaut --out ./frameworks
npx @rgctl/extras frameworks apply java-micronaut --checkout /path/to/rgctl
```

- `jq` for projection. Keep `--limit` bounded and avoid dumping full envelopes.

## Checks

### 1. Field injection sites

Annotations that typically decorate fields:

```bash
for ann in Autowired Inject Resource Value ConfigProperty PersistenceContext; do
  rgctl -f json find --annotation "$ann" --limit 200 \
    | jq -r --arg ann "$ann" '.entities[] | select(.type == "variable") | "\($ann)\t\(.qualified_name)\t\(.file):\(.line)"'
done | sort -u
```

Field injection is not automatically a defect, but it hides dependencies from the
constructor, complicates tests, and breaks final-field immutability. Report the count
and the worst offenders (classes with three or more injected fields).

### 2. Constructor injection coverage

```bash
rgctl -f json relations --edge injects --limit 500 \
  | jq -r '.edges[] | "\(.source.qualified_name) -> \(.target.qualified_name)\t\(.source.file):\(.source.line)"'
```

Compare the set of classes with field injection (step 1) against classes with `Injects`
edges. A class with field injection but no constructor edge is a candidate for
conversion. Do not assume every `Injects` edge is constructor-based: core may emit
field or parameter injection depending on the framework rule.

### 3. Layering: controllers injecting repositories

```bash
rgctl -f json relations --edge injects --limit 500 \
  | jq -r '.edges[] | select((.source.name | test("(Controller|Resource|Endpoint)$")) and (.target.name | test("(Repository|Dao|Mapper)$"))) | "\(.source.qualified_name) -> \(.target.qualified_name)\t\(.source.file):\(.source.line)"'
```

Flag each hit as a layering violation unless the repository is a deliberately thin
read model; ask before asserting intent.

### 4. Circular Injects edges

```bash
rgctl -f json relations --edge injects --limit 500 \
  | jq -r '.edges[] | "\(.source.qualified_name)\t\(.target.qualified_name)"' \
  | sort -u > /tmp/rgctl-di-edges.tsv
awk -F'\t' '{ seen[$1 "\t" $2]=1 } END {
  for (pair in seen) {
    split(pair, p, "\t");
    if (seen[p[2] "\t" p[1]]) print p[1] " <-> " p[2];
  }
}' /tmp/rgctl-di-edges.tsv | sort -u
```

A two-node cycle is often a design smell; report it with both directions and one
representative `file:line` from the edge output.

### 5. Service locator

```bash
rgctl -f json relations --edge calls --limit 500 \
  | jq -r '.edges[] | select(.target.name | test("^(getBean|getService|GetRequiredService|GetService|getKeyedService|resolve|make)$")) | "\(.source.qualified_name) -> \(.target.name)\t\(.source.file):\(.source.line)"'
```

Treat hits as candidates: some are legitimate factories. Check whether the call sits
behind a composition root.

### 6. Framework detection sanity

```bash
rgctl -f json inventory --by lang --limit 20
rgctl -f json find --type class --limit 5
```

If the language is present but there are no `Injects` edges and no DI field
annotations, the framework is likely missing rule coverage. Say so instead of
reporting "no DI issues".

## Output: `DI_AUDIT.md`

1. **Scope** — repo, languages, frameworks detected, index state.
2. **Injection style** — field vs constructor counts, evidence samples.
3. **Layering violations** — controller/repository and similar pairs with `file:line`.
4. **Cycles** — each pair with evidence.
5. **Service locator** — hits with a legit/illegal judgement and reason.
6. **Coverage gaps** — frameworks with no detected DI and the rule pack that would help.
7. **Recommendations** — ordered, smallest-first, each with a verification step.

## Rules

- Read-only: never edit source, graph artifacts, or framework rule files.
- Every finding cites `file:line`; sample at most five examples per category in chat.
- Do not report a violation without checking framework conventions and asking when
  intent is unclear.
- Never start a long-running server or watcher.
