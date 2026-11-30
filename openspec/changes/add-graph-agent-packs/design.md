## Context

`@rgctl/extras` currently installs `skill`, `policy`, and `framework-rules` packs. Skills are instructions loaded into the *current* agent context. Subagents are different: they run in an isolated context, have their own system prompt, and return a compact result. That is a better fit for graph work that reads broadly and produces long intermediate output.

The host landscape (verified 2026-11-30):

| Host | Project directory | Global directory | Relevant frontmatter |
|---|---|---|---|
| Claude Code | `.claude/agents/` | `~/.claude/agents/` | `name`, `description`, `tools`, `model` |
| Cursor | `.cursor/agents/` (also reads `.claude/agents/`) | `~/.cursor/agents/` | `name`, `description`, `model`, `readonly`, `is_background` |
| OpenCode | `.opencode/agents/` | `~/.config/opencode/agents/` | `description`, `mode: subagent`, `model`, `permissions` |
| Gemini CLI | `.gemini/agents/` | `~/.gemini/agents/` | `name`, `description`, `tools`, `model` |

Core's adapter registry has no agent path, and adding one would force a core release plus a new core concept. Extras should own this mapping.

## Goals / Non-Goals

**Goals**
- One canonical agent definition per pack; no per-host source duplication.
- Install into the right directory with the right frontmatter for each supported host.
- Make every agent genuinely graph-native: JSON-first, bounded, evidence-cited, escalation-ordered.
- Keep the installer's existing safety properties (lockfile, marker, drift guard, dry-run, no network).
- Cover the five requested roles and add adjacent high-value ones.

**Non-Goals**
- Replacing skills. If a task fits in one shot, use the skill.
- Runtime agent orchestration or a daemon.
- Hosts without a stable subagent directory (Codex, Antigravity, Zed, …).
- Pinning models. Agents inherit the host/parent model.
- Vendoring third-party tutorials; the tutorial agent composes with them.

## Decisions

### D1 — Canonical `AGENT.md` + per-host renderer

Source:

```yaml
---
name: rgctl-perf-engineer
description: >-
  Performance engineering specialist ...
---
body…
```

The renderer keeps the body verbatim and emits host frontmatter:

- **claude**: `name`, `description`
- **cursor**: `name`, `description`
- **gemini**: `name`, `description`
- **opencode**: `description`, `mode: subagent` (id comes from the filename)

`tools` and `model` are intentionally omitted in v1:
- Tool names differ per host (`Read` vs `read_file` vs permission actions).
- Model ids differ per host; omitting them inherits the parent and avoids broken configs.
- The body states the expected write scope; hosts that support `readonly`/permissions can add it later.

After rendering, the installer stamps `extras-managed: "<id>@<version>"` exactly as for skills.

### D2 — Defaults and unsupported hosts

- Agent packs default to `claude,cursor` (the two most common verified hosts).
- `--tools all` expands to `claude,cursor,opencode,gemini`.
- If the user explicitly names an adapter with no agent directory (for example `codex`), warn and skip it; fail only when nothing valid remains.
- `--global` uses the host's home-relative directory.
- Mixed skill + agent installs resolve their destinations independently in one command.

### D3 — Graph protocol embedded in every agent

Each agent includes the same compact protocol:

1. Confirm readiness with `rgctl -f json status`; re-index with `discover`/`update` when stale.
2. Always `-f json`; bound `--limit`/`--depth`; project with `jq`.
3. Escalate: `find` → `callers`/`relations` → `blast-radius` → `slice`/`cpg`/`inspect`.
4. Cite `file:line`; never infer an edge or runtime behavior from a count.
5. On `ok:false`, use `error_code` and `recovery_command`.
6. Never start a long-running server or watcher; return a summary and the artifact path.

This makes the agents "great with knowledge graphs" by construction, not by hoping the host picks a good strategy.

### D4 — Read-only analysts vs writing generators

Some agents must write artifacts; some must not change code.

- **Read-only source**: perf, threat, architecture reviewer, migration planner, incident responder, API impact. They may write one named report file only.
- **Writes tests**: test generator (test files only, never production code).
- **Writes docs**: docs generator (`docs/architecture/` only).
- **Writes tutorials**: tutorial generator (`docs/tutorial/` only), optionally using `@sshaaf/tutorial-skill`.
- **Writes code**: refactorer, but only after a written plan and with per-batch verification; it must ask before deleting code.

Host `readonly` flags are not used because they would also block `rgctl update` and report writes; scope is enforced by instruction and by the parent agent's review.

### D5 — Catalog and validation

- `pack.json` gains `kind: "agent"`, optional `hosts` (subset of supported ids).
- Validation requires exactly one `AGENT.md`, frontmatter `name`/`description`, `name == id`, no source marker, no `rgctl serve`, JSON-first commands, at least one graph command, and a non-empty body.
- Catalog entries expose `kind: agent` and `hosts`; the installer refuses an agent pack with no supported host.

## Risks / Trade-offs

- **Host format drift** → the renderer is centralized and tested; docs cite the verified matrix; new hosts are additive.
- **Agent over-delegation / loops** → descriptions say when *not* to use; each agent is single-purpose; docs warn that subagents can spawn subagents on some hosts.
- **Instruction-level write scope** → not a security boundary. The security checklist requires explicit paths, small batches, and human review for refactorers.
- **Model/tool omissions** → less tuning per role, but portable and safe defaults.
- **Duplication with core skills** → agents reference the same commands but focus on isolation and synthesis; the README explains when to use which.

## Migration Plan

No users of agent packs yet. Existing packs and installs are unaffected; the catalog gains entries. Users install with `npx @rgctl/extras add <agent-id>`.

## Open Questions

- Whether to add explicit `readonly`/permissions rendering for Cursor/OpenCode in a later version.
- Whether a `--profile` concept is needed to install role bundles (for example "security" or "docs").
- Whether Codex/Antigravity will expose a stable subagent directory.
