## Why

Skills are task playbooks. Some graph-heavy jobs benefit more from **context isolation, a focused system prompt, and independent delegation** than from another checklist in the main conversation: performance triage, test generation, documentation, tutorial authoring, and threat analysis all read widely, produce verbose intermediate output, and hand back a compact result. Every major coding agent now supports custom subagents (Claude Code, Cursor, OpenCode, Gemini CLI), but `rgctl` core ships none and extras only ships skills. This change adds a first-class `agent` pack kind and ten graph-native subagents that know how to interrogate the `rgctl` graph instead of grepping.

The MCP server remains a separate project and is out of scope.

## What Changes

- Add the `agent` pack kind: one canonical `AGENT.md` per pack, rendered per host by the installer.
- Add a verified host matrix and renderer:
  - Claude Code: `.claude/agents/<id>.md` (`name`, `description`), global `~/.claude/agents/`
  - Cursor: `.cursor/agents/<id>.md` (`name`, `description`), global `~/.cursor/agents/`
  - OpenCode: `.opencode/agents/<id>.md` (`description`, `mode: subagent`), global `~/.config/opencode/agents/`
  - Gemini CLI: `.gemini/agents/<id>.md` (`name`, `description`), global `~/.gemini/agents/`
- Default agent hosts are `claude,cursor`; `--tools all` expands to all four; adapters without an agent directory are skipped with a warning instead of failing.
- Ship ten agents: `rgctl-perf-engineer`, `rgctl-test-generator`, `rgctl-docs-generator`, `rgctl-tutorial-generator`, `rgctl-threat-analyzer`, `rgctl-architecture-reviewer`, `rgctl-migration-planner`, `rgctl-refactorer`, `rgctl-incident-responder`, `rgctl-api-impact-analyst`.
- Every agent embeds the same **graph protocol**: `-f json`, bounded queries, query escalation (`find` → `callers`/`relations` → `blast-radius` → `slice`/`cpg`), `file:line` evidence, structured-error recovery, no long-running server.
- Extend catalog, validation, installer lock/marker behavior, tests, docs, and the security checklist. The tutorial agent documents optional use of [`sshaaf/tutorial-skill`](https://github.com/sshaaf/tutorial-skill) for HonKit/Antora output rather than vendoring it.

## Capabilities

### New Capabilities
- `graph-agent-packs`: Canonical agent authoring, per-host rendering and installation, the graph protocol every agent follows, and the initial ten-agent catalog.

### Modified Capabilities
<!-- None: the previous change's specs are not yet archived into openspec/specs/. -->

## Impact

- **New files only** in `rgctl-extras`; no `rgctl` core changes.
- Installer gains an `agent` path in `add`, `info`, `list`, `verify`, and `remove`; existing skill and policy behavior is unchanged.
- New host map (`lib/agent-hosts.js`) independent of core's adapter registry; host ids are validated against that registry.
- Agents write report artifacts (`PERF_REVIEW.md`, `TEST_PLAN.md`, `docs/architecture/*.md`, `docs/tutorial/*`, `THREAT_MODEL.md`, `MIGRATION_PLAN.md`, `INCIDENT_NOTES.md`, `API_IMPACT.md`) and are instructed to keep source edits inside an explicit write scope.
- **Out of scope:** MCP server, Codex/Antigravity agent personas (no stable subagent directory), and runtime graph plugins.
