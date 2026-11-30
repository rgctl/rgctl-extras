## ADDED Requirements

### Requirement: Framework rule packs conform to core's declarative schema
Every `framework-rules` pack SHALL contain exactly one TOML file using one top-level `language` string and one or more `[[rules]]` tables, matching the schema consumed by core's `crates/rgctl-plugin-helpers` build.

Each rule MUST declare `id`, `framework`, `kind`, and non-empty `tags`. `kind` MUST be one of `RouteDecorator`, `RouteCall`, `FieldAnnotationInject`, `CtorOrStereotypeInject`, `ParamWrapperInject`, `ParamCallInject`, or `ConceptTagger`. Rules MUST satisfy the per-kind field requirements:

- `RouteDecorator`: `class_prefix_annotations` and/or `method_annotations`
- `RouteCall`: `router_callees`
- `FieldAnnotationInject` / `CtorOrStereotypeInject`: `annotations`
- `ParamWrapperInject`: `wrapper_types`
- `ParamCallInject`: `provider_calls`
- `ConceptTagger`: `annotations` and/or `call_callees`

Rule ids MUST be unique within a language pack, and the pack's `language` MUST match the catalog entry.

#### Scenario: Valid Micronaut pack
- **WHEN** `node scripts/validate-packs.js` validates `java-micronaut`
- **THEN** every rule has a supported `kind`, non-empty `tags`, and the fields required by that kind
- **AND** validation succeeds

#### Scenario: Unsupported kind is rejected
- **WHEN** a rule declares `kind = "AnnotationInject"`
- **THEN** validation fails with the pack id, rule id, and the list of allowed kinds

#### Scenario: Required field missing
- **WHEN** a `RouteCall` rule has no `router_callees`
- **THEN** validation fails before the pack can be exported or applied

### Requirement: Export and apply to a core checkout
`npx @rgctl/extras frameworks export <id> --out <dir>` SHALL write the validated TOML file to the requested directory without modifying any core checkout. `npx @rgctl/extras frameworks apply <id> --checkout <path>` SHALL copy the TOML into `<path>/crates/rgctl-plugin-helpers/frameworks/`, refuse to overwrite an existing file unless `--force` is supplied, and print the rebuild command.

#### Scenario: Export writes one file
- **WHEN** a user exports `java-micronaut` to `/tmp/frameworks`
- **THEN** `/tmp/frameworks/java-micronaut.toml` exists and matches the pack file byte-for-byte
- **AND** no other files are written

#### Scenario: Apply refuses to clobber an existing rule file
- **WHEN** `frameworks apply` targets a checkout that already contains `frameworks/java-micronaut.toml`
- **THEN** the command exits non-zero and leaves the existing file unchanged
- **AND** `--force` overwrites it after re-validation

#### Scenario: Apply validates the checkout layout
- **WHEN** `--checkout` points at a directory without `crates/rgctl-plugin-helpers/frameworks/`
- **THEN** the command fails with a message identifying the expected core checkout layout

### Requirement: Rules are additive and never loaded at runtime
Framework rule packs MUST NOT replace or duplicate rule ids already present in a supplied core checkout, and extras MUST NOT claim or implement runtime loading of framework rules. The installer MUST state that rules take effect only after a core rebuild.

#### Scenario: Collision with core catalog
- **WHEN** `frameworks apply` runs against a checkout where the pack's rule id already exists
- **THEN** the command fails and names the colliding rule id
- **AND** no file is written

#### Scenario: DI audit is read-only
- **WHEN** the `rgctl-di-audit` skill runs
- **THEN** it reads existing `Injects` and `AnnotatedWith` data via `rgctl -f json relations` and `rgctl -f json find`
- **AND** it does not modify the graph, source files, or rule catalog
