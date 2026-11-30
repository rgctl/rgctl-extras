# rgctl-extras

Community **skills**, **DI/framework rule packs**, and **policy presets** for
[`rgctl`](https://github.com/rgctl/rgctl) — installed independently of the core binary.

Core ships four built-in skills and stays offline-first, single-binary, and release-gated.
Extras is where fast-moving, task-specific, and opinionated content lives. It composes the
stable `rgctl -f json` contract; it never patches core at runtime.

> The MCP server is a **separate project** and is not part of this repository.

## Install

Requires Node.js >= 18 and an `rgctl` binary on `PATH`. The installer has **zero runtime
dependencies** and performs **no network access** during install — packs ship in the npm package.

```bash
# discover
npx @rgctl/extras@latest list
npx @rgctl/extras@latest info rgctl-onboard

# install into the same default adapters core uses
npx @rgctl/extras@latest add rgctl-onboard

# choose adapters, preview, or install globally
npx @rgctl/extras@latest add rgctl-tests --tools cursor,claude,codex,agents,antigravity
npx @rgctl/extras@latest add rgctl-di-audit --dry-run
npx @rgctl/extras@latest add rgctl-onboard --global

# keep the install honest
npx @rgctl/extras@latest verify
npx @rgctl/extras@latest remove rgctl-onboard
```

Default adapters: `cursor,claude,codex,agents,antigravity` (the same defaults as
`rgctl install --skill`). `--tools all` targets every adapter. Adapters that share a
directory (`.agents/skills` for `codex`, `agents`, and `zed`) are deduplicated.

`list --adapters` prints the adapter table generated from the core repository.

## What is in the catalog

| Pack | Kind | What it does |
|---|---|---|
| `rgctl-onboard` | skill | 10-minute architecture brief for an unfamiliar repo |
| `rgctl-change-plan` | skill | pre-edit plan: targets, callers, blast radius, risk, rollback |
| `rgctl-tests` | skill | changed symbols → impacted tests → exact commands |
| `rgctl-di-audit` | skill | field injection, layering, cycles, service-locator audit |
| `java-micronaut` | framework-rules | routes, beans, `@Client`/`@Property` injection |
| `java-quarkus` | framework-rules | CDI scopes, scope-based ctor injection, messaging entry points |
| `java-guice-dagger` | framework-rules | provider/module/qualifier tagging |
| `dotnet-minimal-api` | framework-rules | `MapGet`/… routes, keyed services, locator calls |
| `impact-budgets` | policy | bound blast radius and PR size in CI |
| `strict-review` | policy | new-violations-only review gate with regression failures |
| `legacy-sunset` | policy | temporal grace/SLA/sunset template for legacy paydown |

## DI and framework rules

Core's framework catalog is declarative TOML compiled by `build.rs`. Extras hosts **additive**
rule packs in exactly that schema for frameworks core does not cover yet. They are
**not runtime plugins** and do not change detection until core is rebuilt.

```bash
# hand the validated TOML to a core checkout (upstream PR path)
npx @rgctl/extras@latest frameworks export java-micronaut --out ./frameworks

# or apply directly to a local core source checkout, then rebuild
npx @rgctl/extras@latest frameworks apply java-micronaut --checkout ../rgctl
cargo build --release --locked --bin rgctl
```

`apply` refuses to overwrite existing files, validates the checkout layout, and rejects rule
ids that already exist for the same language in that checkout. Rules must be additive: never
re-declare an annotation core already handles (for example a bare `@Inject`), or the graph will
gain duplicate `Injects` edges.

The `rgctl-di-audit` skill consumes the resulting `Injects`/`AnnotatedWith` data read-only.

## Policies

```bash
npx @rgctl/extras@latest add impact-budgets
rgctl check --policy-file .rgctl-extras/policies/impact-budgets.json
rgctl review check --policy-file .rgctl-extras/policies/strict-review.json
```

Tune the numbers after the first run; presets are starting points, not universal thresholds.

## Install state and safety

- State lives in `.rgctl-extras/` (repo scope) or `~/.rgctl-extras/` (global), outside `.rgctl/`,
  so generated graph artifacts never collide with install metadata.
- Installed Markdown carries `extras-managed: "<id>@<version>"`. It is deliberately **not**
  `rgctl-managed`, so `rgctl install --skill --force` cannot clobber community skills.
- `.rgctl-extras/extras.lock.json` records every installed file, its source digest, and its
  installed digest. `verify` compares them; `remove` deletes only locked files.
- Hand-edited files are preserved. `add` and `remove` refuse to overwrite or delete drifted
  files without `--force`. `--dry-run` prints the plan and touches nothing.
- No `postinstall` scripts. Installing changes what an agent does, so it must be an explicit
  command.

## Relationship to `rgctl install --skill`

| | `rgctl install --skill` | `npx @rgctl/extras add` |
|---|---|---|
| Content | core's embedded pack (4 skills) | community catalog (any number of packs) |
| Network | none (embedded) | none (bundled in the npm package) |
| Requires | `rgctl` | `rgctl` + Node >= 18 |
| Release cadence | core releases | weekly / independent |
| Managed by | core's agent pack | `extras-managed` marker + lockfile |

Core stays network-free by design. If one-command UX is needed later, the smallest acceptable
core surface is `rgctl install --from <local dir>` — see `IDEAS.md` and the OpenSpec design.

## Development

```bash
npm test                          # node --test (49 tests)
npm run validate                  # validate every pack
npm run catalog                   # regenerate catalog.json
npm run catalog:check             # CI: fail if catalog.json is stale
npm run registry -- --from ../rbuilder   # sync adapters from a core checkout
```

Repository layout:

```
bin/        CLI entry point
lib/        installer, catalog, validation, framework export/apply
packs/      skills/, frameworks/, policies/
schema/     pack manifest JSON Schema
scripts/    build-catalog, validate-packs, sync-registry
test/       node --test suites
openspec/   proposal, design, specs, and tasks for this change
```

Contribution rules: [`CONTRIBUTING.md`](CONTRIBUTING.md) · authoring: [`docs/authoring.md`](docs/authoring.md) ·
security review: [`docs/security-checklist.md`](docs/security-checklist.md).

## Roadmap

The full idea catalog and the distribution decision live in [`IDEAS.md`](IDEAS.md). Next
candidates: CI templates, taint rule packs, editor integrations, `init`/`doctor`, and a
standalone installer binary if Node proves to be a blocker.

## License

MIT
