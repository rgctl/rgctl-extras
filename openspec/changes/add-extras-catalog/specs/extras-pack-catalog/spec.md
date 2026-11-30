## ADDED Requirements

### Requirement: Pack manifests and deterministic catalog
The repository SHALL store every pack in its own directory with a `pack.json` manifest, and `scripts/build-catalog.js` MUST generate a deterministic `catalog.json` from those manifests.

`pack.json` MUST declare at least: `id`, `kind` (`skill`, `policy`, `framework-rules`, `template`), `version` (semver), `tier` (`official`, `verified`, `community`), `summary`, `min_rgctl`, `license`, and `tags`. The generated catalog entry MUST additionally contain every shipped file with its SHA-256 hash and the pack's resolved install targets.

#### Scenario: Catalog generation includes hashes for every file
- **WHEN** `node scripts/build-catalog.js` runs over the `packs/` tree
- **THEN** `catalog.json` is written with one entry per `pack.json`, sorted by `id`
- **AND** each entry lists every file under the pack directory with a 64-character lowercase SHA-256 digest
- **AND** running the builder twice produces byte-identical output

#### Scenario: Duplicate pack id is rejected
- **WHEN** two pack directories declare the same `id`
- **THEN** the catalog build fails with a non-zero exit code and names both directories
- **AND** `catalog.json` is not modified

#### Scenario: Stale catalog is detected in CI
- **WHEN** a pack file changes but `catalog.json` is not regenerated
- **THEN** `node scripts/build-catalog.js --check` exits non-zero and reports the stale pack

### Requirement: Compatibility and tier metadata
Every catalog entry SHALL expose its trust tier and the minimum `rgctl` version it supports, and the installer MUST refuse to install a pack when the local `rgctl` is older than `min_rgctl`.

#### Scenario: Incompatible rgctl version
- **WHEN** a user runs `npx @rgctl/extras add rgctl-onboard` with an installed `rgctl` older than the pack's `min_rgctl`
- **THEN** the command exits non-zero before writing any file
- **AND** the message states the installed version, the required version, and the `--ignore-compat` escape hatch

#### Scenario: Tier is visible before install
- **WHEN** a user runs `npx @rgctl/extras info <id>` or `list`
- **THEN** the output includes the tier (`official`, `verified`, or `community`) and `min_rgctl`

### Requirement: Kind-specific install destinations
The installer SHALL route each pack kind to exactly one destination class: `skill` packs to agent skill directories, `policy` packs to `.rgctl-extras/policies/`, and `framework-rules` packs only through `frameworks export`/`frameworks apply` into a core source checkout. Framework rule files MUST NOT be written into agent directories.

#### Scenario: Policy pack destination
- **WHEN** a user adds a `policy` pack
- **THEN** its JSON file is written under `.rgctl-extras/policies/<id>.json`
- **AND** the command prints the matching `rgctl check --policy-file` invocation

#### Scenario: Framework pack does not target agents
- **WHEN** a user runs `add` with a `framework-rules` pack id
- **THEN** the command explains that the pack must be exported or applied to a core checkout
- **AND** no files are written to any agent directory
