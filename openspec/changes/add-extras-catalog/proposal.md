## Why

`rgctl` core intentionally ships a small embedded agent pack (four skills) and a single offline-first binary. That leaves no home for the long tail of high-value, fast-moving user artifacts: task-specific skills, framework extraction rules, DI audits, opinionated policy presets, and templates. Without a separate distribution, every community contribution would force a core release and grow the binary. This change bootstraps `@rgctl/extras`: an independent, community-contributable catalog plus a zero-dependency `npx` installer that composes `rgctl -f json` without changing core behavior. The MCP server is a **separate project** and is explicitly out of scope here.

## What Changes

- Create the `rgctl-extras` repository and `@rgctl/extras` npm package with a **zero-runtime-dependency** CLI: `list`, `info`, `add`, `remove`, `verify`, and `frameworks export|apply`.
- Define a pack model (`pack.json`) and generate a deterministic `catalog.json` with ids, kinds, versions, tiers, compatibility (`min_rgctl`), file hashes, and install targets.
- Install skills into agent directories using an adapter registry **generated from core's** `agent-pack/agents/registry.toml`; default targets match core (`cursor,claude,codex,agents,antigravity`). Support `--tools`, `--global`, `--dry-run`, `--force`, `--json`.
- Track installs in `.rgctl-extras/extras.lock.json`, stamp `extras-managed: <id>@<version>` in installed frontmatter, detect drift by hash, and never overwrite user-modified files without `--force`.
- Ship initial skill packs: `rgctl-onboard`, `rgctl-change-plan`, `rgctl-tests`, and `rgctl-di-audit`.
- Ship **DI/framework rule packs** written in core's declarative framework-catalog TOML schema (`java-micronaut`, `java-quarkus`, `java-guice-dagger`, `dotnet-minimal-api`), a validator mirroring core's schema rules, and `frameworks export|apply` to hand them to a core source checkout for an upstream PR. These are compile-time contributions, **not** runtime plugins.
- Ship generic policy presets (impact budgets, strict review, temporal sunset) installed under `.rgctl-extras/policies/` for `rgctl check --policy-file`.
- Add CI validation, `node --test` coverage, authoring/security/contribution docs, and remove MCP from the extras roadmap (separate project).

## Capabilities

### New Capabilities
- `extras-pack-catalog`: Pack manifests, catalog generation, tiers, compatibility metadata, and install-destination rules.
- `extras-installer`: The `npx @rgctl/extras` CLI contract for installing, removing, verifying, and reporting packs.
- `agent-skill-packs`: Required authoring shape and initial content for community workflow skills.
- `di-framework-rules`: Validation and distribution of declarative DI/framework extraction rules and the read-only DI audit workflow.

### Modified Capabilities
<!-- None: no existing specs in openspec/specs/ -->

## Impact

- **New repository only.** No `rgctl` core crate, command, snapshot format, or JSON schema is modified.
- **Runtime:** Node.js >= 18 for the installer; zero runtime npm dependencies; no network access during install in v1 (packs are bundled in the package).
- **Filesystem:** writes skills only into selected agent dirs and state into `.rgctl-extras/`; framework packs are written only to an explicit `--checkout` path.
- **Security:** skills are instructions an agent will follow, so contributions must pass the security checklist; no `postinstall` scripts; explicit user invocation only.
- **Out of scope:** MCP server (separate project), remote pack download/signing, taint rule packs, CI templates, editor extensions, and `rgctl` core changes. Tracked in `IDEAS.md` as follow-ups.
