## ADDED Requirements

### Requirement: Skill pack authoring shape
Every `skill` pack SHALL contain a `SKILL.md` with YAML frontmatter declaring `name` and `description`, a `pack.json`, and MUST be host-neutral (no IDE-specific variants in v1).

`SKILL.md` MUST state prerequisites, a stepwise workflow, and the expected output artifact. All `rgctl` invocations MUST use `-f json` (or `RGCTL_FORMAT=json`) and MUST bound result size with explicit limits where the command supports them.

#### Scenario: Valid skill passes validation
- **WHEN** `node scripts/validate-packs.js` runs
- **THEN** every skill pack declares `name` and `description` frontmatter
- **AND** every `rgctl` command block that queries the graph uses `-f json`
- **AND** no skill instructs the agent to start `rgctl serve` or a long-running watcher

#### Scenario: Missing frontmatter fails validation
- **WHEN** a skill's `SKILL.md` omits the `description` key
- **THEN** validation fails with the pack id and the missing key

### Requirement: Initial workflow skills
The catalog SHALL include four initial official skills, each installable through the standard adapter registry:

- `rgctl-onboard`: produces an architecture brief for an unfamiliar repository.
- `rgctl-change-plan`: produces an evidence-backed pre-edit change plan with blast radius and affected tests.
- `rgctl-tests`: maps changed symbols to impacted test files and prints the exact test commands.
- `rgctl-di-audit`: audits dependency-injection usage from existing `Injects` edges and annotations.

Each MUST produce a named Markdown artifact in the repository (for example `ARCHITECTURE_BRIEF.md`, `CHANGE_PLAN.md`) or print a bounded report, and MUST cite `file:line` evidence for every finding.

#### Scenario: Onboard brief is evidence-backed
- **WHEN** `rgctl-onboard` runs on an indexed repository
- **THEN** the brief lists entry points, top communities, and highest-centrality symbols
- **AND** every listed symbol includes a file and line reference
- **AND** the commands used are reproducible from the documented steps

#### Scenario: Change plan does not edit code
- **WHEN** `rgctl-change-plan` runs for a requested change
- **THEN** it writes only the plan artifact
- **AND** it does not modify source files or run formatters

### Requirement: Skill safety constraints
Skills MUST NOT require network access, MUST NOT exfiltrate source or secrets, MUST NOT instruct agents to run destructive commands (force-push, recursive delete, database writes), and MUST NOT contain instructions that override higher-priority agent or user instructions.

#### Scenario: Unsafe instruction is rejected in review
- **WHEN** a contributed skill contains a remote upload of repository contents or an unbounded `rm -rf`
- **THEN** the pack is not accepted as `verified` or `official`
- **AND** the security checklist records the rejection

#### Scenario: Offline workflow
- **WHEN** a user runs an installed skill on an air-gapped machine with an existing `.rgctl/` snapshot
- **THEN** every documented step succeeds without network access
