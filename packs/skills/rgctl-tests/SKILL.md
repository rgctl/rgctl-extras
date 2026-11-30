---
name: rgctl-tests
description: >-
  Select the tests that actually reach a change, instead of running the whole suite:
  changed files to symbols, callers to test files, and exact per-ecosystem commands.
  Use after an edit, before opening a PR, or when CI is too slow.
---

# rgctl-tests

## When to Use

- You changed code and need the smallest trustworthy test set.
- CI takes too long and you want a focused pre-push run.
- You are reviewing a PR and want to know what should have been tested.

## Prerequisites

- Repository root with a current `.rgctl/graph.snapshot.bin`.
- `jq` on `PATH`.
- If the index is stale after your edit: `rgctl -f json update --files <changed paths>`.
- If there is no snapshot: `rgctl -f json discover .`.

## Steps

### 1. Collect the changed files

```bash
CHANGED=$( { git diff --name-only HEAD; git diff --name-only --cached; git ls-files --others --exclude-standard; } | sort -u )
printf '%s\n' "$CHANGED"
```

For a branch comparison use `git diff --name-only origin/main...HEAD`.

### 2. Refresh the index for the changed paths

```bash
FILES=$(printf '%s\n' "$CHANGED" | paste -sd, -)
rgctl -f json update --files "$FILES"
```

Skip when the snapshot is already current. Confirm:

```bash
rgctl -f json status | jq '{index_current, dirty_files}'
```

### 3. Map changed files to symbols

```bash
rgctl -f json find --file <path-fragment> --limit 50 \
  | jq -r '.entities[] | select(.type == "function" or .type == "class" or .type == "method") | "\(.qualified_name)\t\(.file):\(.line)"'
```

Keep functions and methods first; a changed class usually means "all of its methods".

### 4. Walk callers into tests

For each changed function (cap at five):

```bash
rgctl -f json callers <name> --class <Class> --depth 2 --limit 100 \
  | jq -r '.callers[] | select(.file | test("(^|/)(src/test|tests?|__tests__|spec|testdata)/|(_test|_spec|Test|Tests|IT)\\.(java|kt|ts|tsx|js|jsx|py|go|rs|cs|rb|php)$")) | "\(.file):\(.line)\t\(.qualified_name)"'
```

For classes, also look for name-based test matches:

```bash
rgctl -f json find <ClassName>Test --limit 20
rgctl -f json find <ClassName>Spec --limit 20
```

If no graph path reaches a test, fall back to the nearest verification: build,
lint, policy check, or a documented manual scenario. State that tests are missing
rather than silently passing.

### 5. Resolve test targets per ecosystem

- **Maven:** `mvn -Dtest=OrderServiceTest test`
- **Gradle:** `./gradlew test --tests 'com.acme.OrderServiceTest'`
- **npm/pnpm/yarn:** `npm test -- src/order/order.service.test.ts`
- **pytest:** `pytest tests/test_order_service.py::test_checkout`
- **Go:** `go test ./internal/orders/...`
- **Cargo:** `cargo test --test order_service`
- **.NET:** `dotnet test --filter FullyQualifiedName~OrderServiceTest`

Prefer the repository's wrapper (`./mvnw`, `./gradlew`) when present.

### 6. Write `IMPACTED_TESTS.md`

Include:

1. **Changed files** — from git.
2. **Changed symbols** — `qualified_name`, `file:line`.
3. **Reached tests** — file, symbol, hop depth.
4. **Commands** — copy-paste ready, ordered fastest-first.
5. **Gaps** — changed symbols with no reaching test, and why (dynamic dispatch,
   reflection, external entry point, missing index edge).
6. **Confidence** — `high` (direct caller test), `medium` (name/path heuristic),
   `low` (fallback only).

## Rules

- Do not run the commands unless the user asks; this skill produces the plan.
- Never claim a test covers a change without a graph path or an explicit heuristic label.
- Bound every query and avoid dumping full JSON.
- Never start a long-running server or watcher.
