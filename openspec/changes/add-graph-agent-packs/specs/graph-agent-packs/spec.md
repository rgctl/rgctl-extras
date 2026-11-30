## ADDED Requirements

### Requirement: Agent pack format and validation
An `agent` pack SHALL contain `pack.json` and exactly one `AGENT.md` at its root. `AGENT.md` MUST declare YAML frontmatter with `name` and `description`, and `name` MUST equal the pack id. The body MUST contain the graph protocol, the role workflow, the write scope, and the expected output artifact.

Validation MUST reject a missing/extra agent file, missing frontmatter, a name mismatch, a source `extras-managed` marker, a `rgctl serve` requirement, `rgctl` graph commands without `-f json`, and a body with no graph command.

#### Scenario: Valid agent pack
- **WHEN** `node scripts/validate-packs.js` runs over `packs/agents/rgctl-perf-engineer`
- **THEN** validation passes and reports the pack as an agent
- **AND** `SKILL.md`-style marker or `serve` requirements are absent

#### Scenario: Name mismatch fails
- **WHEN** `AGENT.md` declares `name: performance-expert` while the pack id is `rgctl-perf-engineer`
- **THEN** validation fails and names both values

### Requirement: Per-host agent rendering
The installer SHALL render one canonical `AGENT.md` into host-specific files:

- Claude Code → `<root>/.claude/agents/<id>.md` with `name` and `description` frontmatter
- Cursor → `<root>/.cursor/agents/<id>.md` with `name` and `description` frontmatter
- OpenCode → `<root>/.opencode/agents/<id>.md` with `description` and `mode: subagent` frontmatter (no `name` field)
- Gemini CLI → `<root>/.gemini/agents/<id>.md` with `name` and `description` frontmatter

The rendered body MUST be byte-identical to the source body. Every rendered file MUST carry the `extras-managed: "<id>@<version>"` marker and be recorded in the lockfile with its installed digest.

#### Scenario: OpenCode rendering
- **WHEN** `rgctl-perf-engineer` is installed for `opencode`
- **THEN** `.opencode/agents/rgctl-perf-engineer.md` starts with `description` and `mode: subagent`
- **AND** it contains no `name` frontmatter key
- **AND** its body matches the source body

#### Scenario: Claude rendering
- **WHEN** the same pack is installed for `claude`
- **THEN** `.claude/agents/rgctl-perf-engineer.md` contains `name: rgctl-perf-engineer` and the description
- **AND** the `extras-managed` marker is present

### Requirement: Agent install destinations and defaults
`add` for an agent pack SHALL default to the `claude` and `cursor` hosts. `--tools all` MUST expand to `claude, cursor, opencode, gemini`. `--global` MUST use the host's user-level directory (`~/.claude/agents`, `~/.cursor/agents`, `~/.config/opencode/agents`, `~/.gemini/agents`).

An adapter without an agent directory MUST be skipped with a warning when the user explicitly requests it, and the command MUST fail only when no supported host remains. Agent packs MUST NOT be written to skill directories.

#### Scenario: Default agent install
- **WHEN** a user runs `add rgctl-threat-analyzer` without `--tools`
- **THEN** exactly `.claude/agents/rgctl-threat-analyzer.md` and `.cursor/agents/rgctl-threat-analyzer.md` are created

#### Scenario: Unsupported host is skipped
- **WHEN** a user runs `add rgctl-threat-analyzer --tools codex,claude`
- **THEN** the command warns that `codex` has no agent directory
- **AND** it installs only into `.claude/agents/` and exits zero

#### Scenario: No supported host
- **WHEN** a user runs an agent install with `--tools codex` only
- **THEN** the command exits non-zero before writing anything

#### Scenario: Global agent install
- **WHEN** `--global --tools gemini` is used
- **THEN** the file is written under `~/.gemini/agents/`

### Requirement: Graph-native agent contract
Every agent pack SHALL embed the same graph protocol: confirm `rgctl -f json status`; use `-f json` for graph queries; bound `--limit`/`--depth`; escalate from `find` to `callers`/`relations`, then `blast-radius`, then `slice`/`cpg`/`inspect`; cite `file:line`; use `error_code`/`recovery_command` on failure; and never start a long-running server or watcher.

Each agent MUST declare a write scope and an output artifact. Read-only analyst agents MUST NOT modify source. The test generator MUST limit writes to test files; the docs and tutorial generators MUST limit writes to their documentation directories; the refactorer MUST produce a plan before edits and verify each batch.

#### Scenario: Read-only agent
- **WHEN** `rgctl-perf-engineer` runs
- **THEN** it may write only `PERF_REVIEW.md`
- **AND** its instructions forbid editing source, configuration, or the graph

#### Scenario: Test generator scope
- **WHEN** `rgctl-test-generator` runs
- **THEN** its instructions allow writes only to test paths and forbid production-code edits

### Requirement: Initial agent catalog
The catalog SHALL include ten official agents:

- `rgctl-perf-engineer` — performance engineering from hotspots, call paths, and slices; writes `PERF_REVIEW.md`.
- `rgctl-test-generator` — tests from changed symbols and path conditions; writes test files and `TEST_PLAN.md`.
- `rgctl-docs-generator` — architecture docs, ADRs, and diagrams; writes under `docs/architecture/`.
- `rgctl-tutorial-generator` — tutorial/course outline and chapters; writes under `docs/tutorial/` and optionally composes with `@sshaaf/tutorial-skill`.
- `rgctl-threat-analyzer` — STRIDE/attack surface and taint evidence; writes `THREAT_MODEL.md`.
- `rgctl-architecture-reviewer` — communities, coupling, cycles, and policy; writes `ARCHITECTURE_REVIEW.md`.
- `rgctl-migration-planner` — dependency-ordered migration plan; writes `MIGRATION_PLAN.md`.
- `rgctl-refactorer` — clones/dead code driven refactor with plan and batches; writes `REFACTOR_PLAN.md` and code.
- `rgctl-incident-responder` — stack trace to call paths and recent churn; writes `INCIDENT_NOTES.md`.
- `rgctl-api-impact-analyst` — routes/exports/injection impact and breaking-change report; writes `API_IMPACT.md`.

Each agent's description MUST state concrete delegation triggers, and the README MUST explain when to use an agent versus a skill.

#### Scenario: Catalog completeness
- **WHEN** the catalog is generated
- **THEN** it contains all ten agent ids with `kind: agent`
- **AND** each has a non-empty description and a declared output artifact

#### Scenario: Tutorial composition
- **WHEN** `rgctl-tutorial-generator` is used
- **THEN** it can produce a graph-derived outline and chapters under `docs/tutorial/`
- **AND** it documents `@sshaaf/tutorial-skill` as an optional HonKit/Antora renderer rather than requiring it
