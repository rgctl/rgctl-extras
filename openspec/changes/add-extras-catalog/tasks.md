## 1. Repository foundation

- [x] 1.1 Create `package.json` for `@rgctl/extras` with `engines.node >= 18`, a `rgctl-extras` bin, **no runtime dependencies**, and **no** `postinstall`/`preinstall`/`install` scripts.
- [x] 1.2 Add `README.md`, `LICENSE` (MIT), `.gitignore`, and `npm-shrinkwrap`-free layout for a zero-dependency package.
- [x] 1.3 Add `scripts/` entry points: `build-catalog.js`, `validate-packs.js`, `sync-registry.js`.

## 2. Agent adapter registry

- [x] 2.1 Implement `scripts/sync-registry.js` to parse core's `agent-pack/agents/registry.toml` (`--from <path>`), validate required fields, and emit a deterministic `lib/registry.json`.
- [x] 2.2 Encode core defaults (`cursor,claude,codex,agents,antigravity`), `all` expansion, unknown-id warnings, shared-destination dedupe (`.agents/skills`), and global-path support in a reusable adapter module.
- [x] 2.3 Generate and commit `lib/registry.json` from the current core checkout; add a test that every entry has a repo-relative skills path.

## 3. Pack model, catalog, and validation

- [x] 3.1 Add `schema/pack.schema.json` documenting required manifest fields, pack kinds, and tiers.
- [x] 3.2 Implement `scripts/build-catalog.js` to validate manifests, hash every pack file (SHA-256), sort entries by id, and support `--check` for stale catalogs.
- [x] 3.3 Implement `scripts/validate-packs.js` for skill frontmatter, JSON-first command guidance, framework TOML schema checks, policy JSON validity, unique ids, and cross-field requirements (language/kind/required fields).
- [x] 3.4 Add `catalog.json` generation and a test proving duplicate ids and stale catalogs fail.

## 4. Initial skill packs

- [x] 4.1 `packs/skills/rgctl-onboard`: architecture brief workflow (`status`, `inventory`, `communities`, `metrics`, `find`, `blast-radius`) writing `ARCHITECTURE_BRIEF.md`.
- [x] 4.2 `packs/skills/rgctl-change-plan`: pre-edit plan with blast radius, callers, slices, risk, and rollback hints writing `CHANGE_PLAN.md`.
- [x] 4.3 `packs/skills/rgctl-tests`: changed symbols → impacted test files → exact Maven/Gradle/npm/pytest/go/cargo commands.
- [x] 4.4 `packs/skills/rgctl-di-audit`: field injection, service locator, layering, and circular `Injects` audit with `file:line` evidence; strictly read-only.
- [x] 4.5 Ensure every skill documents prerequisites, bounded JSON commands, expected output, and no `rgctl serve`/network dependency.

## 5. DI/framework rule packs and policy presets

- [x] 5.1 `packs/frameworks/java-micronaut`: routes (`@Controller`, `@Get`/`@Post`/…), stereotypes (`@Singleton`, `@Factory`, `@Client`), and `@Client` injection.
- [x] 5.2 `packs/frameworks/java-quarkus`: CDI stereotypes/scopes, `@ConfigProperty` injection, and messaging entrypoints (`@Incoming`/`@Outgoing`).
- [x] 5.3 `packs/frameworks/java-guice-dagger`: provider/binding taggers (`@Provides`, `@Binds`, `@Module`, `@Component`) and injection annotations not already covered by core.
- [x] 5.4 `packs/frameworks/dotnet-minimal-api`: `MapGet`/`MapPost`/… routes, `[FromKeyedServices]`/`[FromServices]` injection, and `GetRequiredService` service-locator tagging.
- [x] 5.5 Add `packs/policies/budgets`, `packs/policies/strict-review`, and `packs/policies/legacy-sunset` as valid policy JSON presets.
- [x] 5.6 Implement `frameworks export|apply` with layout checks, collision detection against a checkout, `--force`, and a printed rebuild command.

## 6. Installer CLI

- [x] 6.1 Implement `list`, `search`, and `info` (kind/tier/compatibility), with `--json` envelopes.
- [x] 6.2 Implement `add` for `skill`, `policy`, and `framework-rules` kinds with kind-specific destinations, default tools, `--tools all`, `--global`, `--dry-run`, `--force`, and compatibility gating.
- [x] 6.3 Implement `.rgctl-extras/extras.lock.json` and `~/.rgctl-extras/extras.lock.json` with source/install digests, adapter, and version.
- [x] 6.4 Implement `extras-managed` frontmatter stamping plus drift detection and no-op re-install.
- [x] 6.5 Implement `remove` (locked files only, empty-dir cleanup, drift guard) and `verify` (ok/missing/modified/unmarked; non-zero on drift).
- [x] 6.6 Ensure all human progress goes to stderr, `--json` writes a single stdout object, and no command performs network I/O.

## 7. Tests and CI

- [x] 7.1 Add `node --test` suites for catalog determinism/duplicates/staleness, registry defaults/dedupe, and pack validation failures.
- [x] 7.2 Add installer tests using temp directories: default install, idempotent re-add, drift refusal and `--force`, `--dry-run`, `remove`, `verify`, policy destination, and framework-pack refusal.
- [x] 7.3 Add framework tests: export byte parity, apply layout failure, collision detection, and invalid-kind/required-field failures.
- [x] 7.4 Add `.github/workflows/ci.yml` running `npm test`, catalog `--check`, pack validation, and `openspec validate --strict`.

## 8. Documentation and roadmap alignment

- [x] 8.1 `README.md`: install/usage, supported adapters, state dir, safety model, and difference from `rgctl install --skill`.
- [x] 8.2 `docs/authoring.md`: pack layout, frontmatter, catalog regeneration, framework schema reference, and review checklist.
- [x] 8.3 `docs/security-checklist.md`: prompt-injection, network, destructive-command, and secret-handling review criteria.
- [x] 8.4 `CONTRIBUTING.md`: tiers, review process, and additive-only framework rule policy.
- [x] 8.5 Update `IDEAS.md`: remove MCP (separate project), add the DI/framework rules section, and link this change.

## 9. Verification

- [x] 9.1 Run `node scripts/build-catalog.js --check`, `node scripts/validate-packs.js`, and `node --test`.
- [x] 9.2 Run `openspec validate add-extras-catalog --strict`.
- [x] 9.3 Manually install `rgctl-onboard` into a temp repo and confirm `info`, `add --dry-run`, `add`, `verify`, and `remove` behavior.
