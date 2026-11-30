# Contributing to rgctl-extras

Thanks for contributing. Extras exists so useful workflows can ship without a core release.

## What fits here

- Task-specific skills (`packs/skills/`).
- Graph-native subagents (`packs/agents/`).
- Framework/DI extraction rules for the core catalog (`packs/frameworks/`).
- Architecture policy presets (`packs/policies/`).
- Authoring docs, fixtures, examples, and tests.

What does **not** fit: the MCP server (separate project), changes to `rgctl` core behavior,
runtime plugins, and anything that needs a network call during install.

## Trust tiers

- **official** — maintained by the core team, reviewed, tested.
- **verified** — reviewed by a maintainer, CI green, known-good example.
- **community** — listed, not reviewed; installed at the user's discretion. Must not claim
  official support.

New packs start as `community` or `verified`; promotion requires a maintainer review, a
known-good example, and no open correctness issues.

## Add a pack

1. Create `packs/<kind>/<id>/` with `pack.json` and content. See
   [`docs/authoring.md`](docs/authoring.md) for the schema of each kind.
2. Regenerate the catalog:

   ```bash
   node scripts/build-catalog.js
   ```

3. Validate and test:

   ```bash
   node scripts/validate-packs.js
   node scripts/build-catalog.js --check
   node --test
   ```

4. Complete the [security checklist](docs/security-checklist.md).
5. Open a PR with: the pack, the regenerated `catalog.json`, and a short example of what the
   user gets.

## Skill quality bar

- Frontmatter `name` equals the pack id; `description` names concrete triggers.
- JSON-first, bounded, offline, no server.
- Read-only unless explicitly stated; ask before writing.
- Evidence with `file:line`; label confidence and gaps.
- No duplication of a core skill without a clear, narrower purpose.

## Agent packs

- One canonical `AGENT.md`; the installer renders for Claude, Cursor, OpenCode, and Gemini.
- Required sections: `Role`, `When to Use`, `Graph Protocol`, `Workflow`, `Output`, `Write Scope`.
- State concrete delegation triggers in `description` and when *not* to use the agent.
- Declare the artifact and write scope; read-only agents write one report, generators write only
  their docs/test directories, and the refactorer must plan before editing.
- No model or tool lists; inheritance keeps the pack portable.
- Do not duplicate a skill without a clear reason; explain the context-isolation benefit.

## Framework rules

- Additive only: do not re-declare annotations core already handles.
- Unique ids, correct `language`, non-empty `tags`, known-good example.
- Document the framework version you validated against.
- `frameworks apply` must succeed against a current core checkout.

## Policy presets

- Use only documented keys; unknown keys fail validation.
- Explain every number in the PR description.
- Presets are starting points; make them easy to override.

## Review process

1. CI: tests, validation, catalog freshness, OpenSpec validation.
2. Maintainer review against the authoring rules and security checklist.
3. For framework rules: collision check against the core catalog and a rebuild test.
4. Merge; the pack becomes installable with the next npm release (or immediately on `main`
   for `npx` from a git ref).

## Versioning

- Pack semver is independent of the extras package version.
- Bump the pack version when its content or behavior changes.
- `min_rgctl` must be raised when a skill starts using a newer command or flag.
- Breaking a skill's output artifact name or required command is a major bump.

## Licensing

By contributing you agree your work is licensed under MIT (see `LICENSE`). Only submit content
you have the right to license.

## Conduct

Be direct, specific, and kind. Review the work, not the person. Security issues go through a
private advisory, not a public PR.
