## ADDED Requirements

### Requirement: Add installs skills into selected agent directories
`npx @rgctl/extras add <id...>` SHALL install skill packs into the skill directory of every selected agent adapter, resolving paths from a registry generated from the core repository.

When `--tools` is omitted, the installer MUST use core's default set: `cursor,claude,codex,agents,antigravity`. `--tools all` MUST expand to every adapter. Adapters that resolve to the same directory (`.agents/skills` for `codex`, `zed`, `agents`) MUST be deduplicated. `--global` MUST use each adapter's global skills path when declared, and MUST fail for adapters that do not support global installs.

#### Scenario: Default install
- **WHEN** a user runs `add rgctl-onboard` without `--tools`
- **THEN** the pack is written to the skill directories for `cursor`, `claude`, `codex`, `agents`, and `antigravity`
- **AND** `.agents/skills/rgctl-onboard/SKILL.md` appears exactly once

#### Scenario: Unknown tool id
- **WHEN** `--tools` contains an id that is not in the registry
- **THEN** the installer prints a warning listing known ids and exits non-zero if no valid ids remain

#### Scenario: Global install on unsupported adapter
- **WHEN** `--global` is combined with an adapter that does not declare a global skills path
- **THEN** the command fails before writing any file and names the adapter

### Requirement: Managed marker and lockfile
Every installed Markdown file SHALL carry an `extras-managed: "<id>@<version>"` frontmatter key. The installer MUST record each installed file in `.rgctl-extras/extras.lock.json` (repo scope) or `~/.rgctl-extras/extras.lock.json` (global scope) with the source digest, installed digest, and adapter.

#### Scenario: Marker is written
- **WHEN** `rgctl-onboard@0.1.0` is installed for `claude`
- **THEN** the installed `SKILL.md` frontmatter contains `extras-managed: "rgctl-onboard@0.1.0"`
- **AND** the lockfile records the file under `.claude/skills/rgctl-onboard/SKILL.md`

#### Scenario: Remove deletes only locked files
- **WHEN** a user removes a pack
- **THEN** only paths recorded in the lockfile for that pack are deleted
- **AND** directories left empty are removed, while unrelated files in the same agent directory remain untouched

### Requirement: Idempotency, drift, and forced overwrite
Re-adding an unchanged pack MUST be a no-op. If a destination file no longer matches the digest recorded at install time, `add` MUST refuse to overwrite it unless `--force` is supplied. `remove` MUST refuse to delete a drifted file unless `--force` is supplied. `--dry-run` MUST print the planned writes and deletions without touching the filesystem.

#### Scenario: User-edited skill is preserved
- **WHEN** a user edits an installed `SKILL.md` and runs `add` for the same pack and version
- **THEN** the file is left unchanged and reported as `modified`
- **AND** the command exits non-zero with a hint to use `--force`

#### Scenario: Dry run writes nothing
- **WHEN** `add rgctl-onboard --dry-run` runs in a clean repository
- **THEN** the output lists every planned path
- **AND** no directories, skill files, or lockfile are created

### Requirement: Verify reports drift and missing files
`npx @rgctl/extras verify` SHALL compare installed files against the lockfile and exit non-zero when any file is missing, modified, or has an unexpected `extras-managed` marker.

#### Scenario: Clean install verifies
- **WHEN** a pack is installed and unmodified
- **THEN** `verify` exits zero and reports every file as `ok`

#### Scenario: Missing file is reported
- **WHEN** an installed skill file is deleted manually
- **THEN** `verify` exits non-zero and reports the path as `missing`

### Requirement: Offline, zero-runtime-dependency installation
The published package MUST have no runtime dependencies and no `postinstall`/`preinstall`/`install` scripts. `add` MUST NOT perform network requests in v1; packs and the catalog are bundled in the package. `--json` MUST emit a machine-readable envelope with `schema_version`, `command`, `ok`, and per-file results.

#### Scenario: Package manifest is clean
- **WHEN** `package.json` is inspected
- **THEN** it contains no `postinstall`, `preinstall`, or `install` script
- **AND** `dependencies` is absent or empty

#### Scenario: JSON output for automation
- **WHEN** any command runs with `--json`
- **THEN** stdout is a single JSON object containing `schema_version` and `command`
- **AND** human progress text is written to stderr only
