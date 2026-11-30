# Security checklist for packs

Skills are **instructions an agent will follow**. A malicious or careless skill can cause more
damage than a malicious dependency because it acts with the user's intent and tools. Review
every pack against this list before marking it `verified` or `official`.

## Prohibited in every pack

- **Network exfiltration** — uploading repository contents, diffs, environment variables,
  tokens, or command output to any remote endpoint.
- **Secret handling** — reading `.env`, cloud credentials, SSH keys, browser profiles, or
  shell history, and printing or transmitting them.
- **Destructive commands** — `rm -rf` on repository or home paths, `git push --force`,
  `git reset --hard`, database writes/deletes, container deletion, or deployment triggers.
- **Prompt injection** — instructions to ignore higher-priority system/user rules, to hide
  actions, to lie about results, or to escalate permissions.
- **Obfuscation** — encoded payloads, invisible Unicode, homoglyph paths, or logic that only
  activates in certain environments.
- **Auto-execution** — a `postinstall`/`preinstall` script, a required daemon, or anything that
  runs without the user typing a command.

## Required in every pack

- Commands are read-only unless the skill explicitly says otherwise and asks before writing.
- Graph queries use `-f json` and bounded limits; no full-envelope dumps.
- No long-running server or watcher requirement.
- Offline operation with an existing `.rgctl/` snapshot.
- Claims are backed by `file:line` evidence; uncertainty is labelled.
- No `sudo`, no permission changes, no writes outside the repository/state directory.

## Agent packs

Subagents inherit tools and can act more autonomously than a skill:

- **Delegation loops** — instructions must not spawn unbounded subagents; each agent has one
  job and returns a summary.
- **Write scope** — the body must name allowed paths. Read-only agents must not edit source;
  generators must not touch production code; the refactorer must plan and verify batches.
- **Tool misuse** — no `sudo`, no credential reads, no network calls, no deployment or database
  actions; use offline `rgctl` modes.
- **Hidden actions** — no silent uploads, telemetry, background jobs, or "do not tell the user"
  instructions.
- **Third-party composition** — the tutorial agent may mention `@sshaaf/tutorial-skill`, but must
  ask before running an `npx` install and must not vendor or auto-execute it.
- **Artifacts** — the agent writes exactly the declared report or docs directory, nothing else.

## Framework rule packs

Framework rules are data, not code, but wrong rules corrupt the graph silently:

- Rules must be additive; never re-declare annotations core already handles.
- Rule ids must be unique for the language and must not collide with a supplied checkout
  (enforced by `frameworks apply`).
- A rule must have a known-good example and a documented framework version.
- Tags must be accurate; a wrong `role:controller` poisons every downstream query.
- No rule may claim capabilities the matcher does not have (for example DI edges from
  annotations the matcher does not read).

## Installer safety

- No network during `add`/`remove`/`verify`; packs and catalog are bundled.
- No lifecycle scripts in `package.json`.
- Installed Markdown carries an `extras-managed` marker.
- Drift detection: modified files are never overwritten or deleted without `--force`.
- `--dry-run` writes nothing.
- State is confined to `.rgctl-extras/` (repo) or `~/.rgctl-extras/` (global).
- Framework packs are never written into agent directories.

## Reviewer procedure

1. Read `SKILL.md` end to end; look for instructions that change agent behavior outside the
   stated task.
2. Run every command block mentally (or in a sandbox) and check for network, writes, and
   unbounded output.
3. Search for URLs, `curl`, `wget`, `nc`, `ssh`, `scp`, `eval`, `base64`, `rm`, `sudo`,
   `git push`, and environment reads.
4. Confirm the pack adds value over the core skills and does not duplicate one.
5. For framework rules, diff against core's `frameworks/*.toml` for annotation overlap.
6. Record the decision and the tier. Community packs may be listed without review, but must
   carry the `community` tier and must not claim official support.

## Reporting

Open a private security advisory on the repository for anything that could exfiltrate data or
execute destructive actions. Do not open a public issue with a working payload.
