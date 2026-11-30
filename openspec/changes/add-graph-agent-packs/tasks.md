## 1. Agent model and host matrix

- [x] 1.1 Add `lib/agent-hosts.js` with the verified host map (Claude, Cursor, OpenCode, Gemini), local/global directories, frontmatter mode, default hosts, and a supported-host check.
- [x] 1.2 Add `renderAgent(source, host)` that preserves the body verbatim and emits `name`+`description` (Claude/Cursor/Gemini) or `description`+`mode: subagent` (OpenCode), then applies the `extras-managed` marker.
- [x] 1.3 Extend the pack schema and validator with `kind: agent`, optional `hosts`, frontmatter checks, JSON-first command checks, and `AGENT.md` file rules.
- [x] 1.4 Extend the catalog builder to emit `kind: agent` and `hosts`.

## 2. Installer support

- [x] 2.1 Resolve agent destinations independently from skill destinations; default to `claude,cursor`, expand `--tools all` to all four hosts, and honor `--global`.
- [x] 2.2 Warn and skip adapters without an agent directory; fail only when nothing valid remains; never write agent files into skill directories.
- [x] 2.3 Route agent packs through the same plan/status/lock/marker/drift/remove/verify path as skills.
- [x] 2.4 Update `list`, `info`, and human/JSON output to describe agent packs and their host support.

## 3. Agent catalog

- [x] 3.1 `packs/agents/rgctl-perf-engineer` — hotspots, centrality, churn, slices; `PERF_REVIEW.md`; read-only.
- [x] 3.2 `packs/agents/rgctl-test-generator` — changed symbols, callers, path conditions; test files + `TEST_PLAN.md`; test-only writes.
- [x] 3.3 `packs/agents/rgctl-docs-generator` — communities, relations, exports; `docs/architecture/`; read-only source.
- [x] 3.4 `packs/agents/rgctl-tutorial-generator` — pedagogical outline, chapters, exercises; `docs/tutorial/`; optional `@sshaaf/tutorial-skill`.
- [x] 3.5 `packs/agents/rgctl-threat-analyzer` — attack surface, STRIDE, taint/vuln evidence; `THREAT_MODEL.md`; read-only.
- [x] 3.6 `packs/agents/rgctl-architecture-reviewer` — communities, coupling, cycles, policy; `ARCHITECTURE_REVIEW.md`; read-only.
- [x] 3.7 `packs/agents/rgctl-migration-planner` — dependency-ordered plan and boundaries; `MIGRATION_PLAN.md`; read-only.
- [x] 3.8 `packs/agents/rgctl-refactorer` — clone/dead-code plan, small batches, verification; `REFACTOR_PLAN.md` + code.
- [x] 3.9 `packs/agents/rgctl-incident-responder` — stack trace → callers/slices/co-change; `INCIDENT_NOTES.md`; read-only.
- [x] 3.10 `packs/agents/rgctl-api-impact-analyst` — routes/exports/injects and breaking-change report; `API_IMPACT.md`; read-only.

## 4. Tests and CI

- [x] 4.1 Tests for host rendering: Claude/Cursor/Gemini `name`, OpenCode `mode: subagent` and no `name`, body parity, marker, idempotent re-render.
- [x] 4.2 Tests for agent install defaults, `--tools all`, unsupported-host warnings/skip, no-supported-host failure, global paths, and mixed skill+agent installs.
- [x] 4.3 Validation tests: missing `AGENT.md`, name mismatch, source marker, non-JSON command, `serve`, unsupported `hosts` value.
- [x] 4.4 Catalog tests: all ten agents present, sorted, hashed, `kind: agent`.
- [x] 4.5 Run the full suite, catalog `--check`, pack validation, and OpenSpec validation in CI.

## 5. Documentation and alignment

- [x] 5.1 README: agent catalog table, host matrix, install examples, agent-vs-skill guidance, global paths.
- [x] 5.2 `docs/authoring.md`: agent pack layout, canonical frontmatter, renderer behavior, write-scope requirements, review checklist.
- [x] 5.3 `docs/security-checklist.md`: delegation loops, write scope, hidden actions, third-party composition (`tutorial-skill`).
- [x] 5.4 `CONTRIBUTING.md`: agent packs, host coverage expectations, and the read-only/write-scope rule.
- [x] 5.5 `IDEAS.md`: add the agent category and mark the requested roles as shipped.
- [x] 5.6 Update `README`/catalog counts and the install examples.

## 6. Verification

- [x] 6.1 `node scripts/build-catalog.js --check`, `node scripts/validate-packs.js`, `node --test`, `openspec validate add-graph-agent-packs --strict`.
- [x] 6.2 Manual install of one agent into Claude, Cursor, OpenCode, and Gemini temp roots, plus `verify` and `remove`.
- [x] 6.3 Confirm no core files were modified and commit the change.
