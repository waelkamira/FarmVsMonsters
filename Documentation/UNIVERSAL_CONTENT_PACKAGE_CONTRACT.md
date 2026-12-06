# Universal Content Package Contract

## Scope

This is the official versioned package contract for generated FarmVsMonsters content. It extends the existing Studio registry and package import pipeline. It does not add a second asset registry, Phaser runtime, FX Studio, or battle loop.

## Security

- Package files are untrusted data.
- ZIP paths are traversal checked, compressed archives and total uncompressed package contents are limited to 20 MB, and each uncompressed file is limited to 8 MB across plant, cutout, and universal packages.
- JSON schemas are validated before an asset record or file is written.
- PNG resources are signature checked.
- JavaScript, dynamic modules, callbacks, eval code, and package scripts are never loaded or executed.
- Unsupported or unknown files are returned as `unknownFiles` and are never registered as executable resources.

## Universal manifest

```json
{
  "packageFormat": "fvm-universal-package",
  "packageVersion": 1,
  "schemaVersion": "1.0",
  "metadata": {
    "packageId": "example-mechanical-tower",
    "name": "Example Mechanical Tower",
    "description": "Synthetic mechanical enemy example"
  },
  "assets": [
    {
      "id": "example-mechanical-tower",
      "type": "monster",
      "name": "Example Mechanical Tower",
      "previewResourceId": "rider-preview",
      "componentIds": ["tower-rig", "tower-melee", "machine-ranged", "tower-projectile"]
    }
  ],
  "components": [
    { "id": "tower-rig", "type": "RigComponent", "config": { "rigId": "tower-rig", "root": { "x": 0, "y": 0 }, "parts": [{ "id": "tower-body", "parentId": "root", "point": { "x": 0, "y": 0 } }] } },
    { "id": "tower-melee", "type": "MeleeComponent", "config": { "range": 180, "damage": 35, "cooldownMs": 1800 } },
    { "id": "machine-ranged", "type": "RangedAttackComponent", "config": { "projectileId": "machine-bolt", "weaponAttachmentId": "machine-muzzle", "cooldownMs": 2200, "damage": 24 } },
    { "id": "tower-projectile", "type": "ProjectileComponent", "config": { "projectileId": "machine-bolt", "resourceId": "machine-bolt-image", "speed": 520, "range": 700, "collisionRadius": 22, "trajectory": "straight" } }
  ],
  "capabilities": [
    { "id": "tower-melee-primary", "type": "melee-attack", "componentId": "tower-melee", "config": { "range": 180, "cooldownMs": 1800, "damageMultiplier": 1, "attachmentId": "tower-hand" } },
    { "id": "machine-ranged-primary", "type": "projectile-attack", "componentId": "machine-ranged", "config": { "projectileAssetId": "machine-bolt", "projectileResourceId": "machine-bolt-image", "speed": 520, "range": 700, "cooldownMs": 2200, "damageMultiplier": 0.8, "attachmentId": "machine-muzzle" } }
  ],
  "relationships": [
    { "type": "weapon-attached", "parentId": "example-mechanical-tower", "childId": "machine-ranged", "attachmentId": "machine-muzzle" }
  ],
  "resources": [
    { "id": "rider-preview", "path": "preview.png", "type": "image", "required": true, "format": "png", "role": "preview" },
    { "id": "machine-bolt-image", "path": "resources/machine-bolt.png", "type": "image", "required": true, "format": "png", "role": "projectile" }
  ],
  "dependencies": [],
The `engineVersion` value is a concrete producer target version, checked against the supported Phaser compatibility range: `3.90.0` and later Phaser 3 minor/patch releases are accepted; Phaser versions below 3.90 or outside major version 3 are rejected. Legacy plant packages without engine metadata remain accepted; when a plant package declares engine metadata, both `engine: "phaser"` and a compatible `engineVersion` are required.

  "compatibility": {
    "engine": "phaser",
    "engineVersion": "3.90.0",
    "minimumSchemaVersion": "1.0"
  },
  "preview": { "approximate": true, "cleanup": "required" }
}
```

The ZIP may contain resources under `assets/`, `resources/`, or `components/`. Normalize package-root folders when reading a single top-level package directory.

## Supported component types

`VisualComponent`, `AnimationComponent`, `RigComponent`, `AttachmentComponent`, `WeaponComponent`, `ProjectileComponent`, `MeleeComponent`, `RangedAttackComponent`, `CombatComponent`, `MovementComponent`, `MountComponent`, `VehicleComponent`, `EffectComponent`, `AudioComponent`, `StatusEffectComponent`, `HealthComponent`, and `TargetingComponent`.

Component types are schemas for authoring data. They are not arbitrary executable code.

## Supported trusted capabilities

`melee-attack`, `projectile-attack`, `area-attack`, `status-effect`, `mount`, `vehicle`, `attachment`, `movement`, `health`, `targeting`, and `weapon`.

New executable behavior requires a trusted implementation and schema version. Package configuration selects existing implementations by capability type and attachment/component references.

## Resource rules

- Required resources must exist.
- Optional resources may be omitted.
- Images must be PNG for universal preview resources.
- Unknown files are reported; JavaScript and scripts are not executed or registered.
- Resource relationships must reference declared identifiers.

## Backward compatibility

Existing `1.0` plant packages and M003 cutout monster packages remain accepted through the existing importers. Legacy imports are represented in the universal package field for consistent Studio discovery and do not change the old package formats.

## Strict field validation and error codes

Version 1.0 universal package objects are closed contracts. Fields not listed by the corresponding manifest, metadata, asset, component, capability, relationship, resource, dependency, compatibility, preview, or component schema are rejected; they are not silently discarded. Capability configuration is also closed by capability type.

Unknown values and unknown fields have distinct stable codes:

- `UNKNOWN_FIELD`: a field is not declared at its object path.
- `UNKNOWN_CAPABILITY`: a capability type is not in the trusted capability vocabulary.
- A known capability that has no verified runtime adapter remains a known-but-unsupported capability and is reported in `unsupported_capabilities`; it is not classified as an unknown capability.

Machine-readable validation reports retain the existing category arrays and add an `errors` array. Each entry has this shape:

```json
{
  "code": "UNKNOWN_FIELD",
  "path": "assets[0].unexpectedField",
  "category": "correctable_errors",
  "message": "Unknown field at assets[0].unexpectedField."
}
```

The universal stage package envelope and stage configuration use the same `UNKNOWN_FIELD` code and include the offending path. To add a new field or capability, update the versioned schema and trusted implementation vocabulary through a reviewed code change before producers emit it.

## Standalone package validation

From the `web/` directory, validate a ZIP archive or an unpacked package directory without starting Next.js:

```bash
npm run package:validate -- ./path/to/package.zip
npm run package:validate -- ./path/to/package-folder --json
```

The command uses the same package extractors and validators as Studio for universal packages, universal stage packages, legacy plant packages, and cutout monster packages. It validates bundled resources and decodes PNG previews, but it does not write to the registry, publish assets, execute uploaded scripts, or mutate the package.

Exit codes are stable: `0` means valid, `1` means the package is invalid or could not be read, and `2` means invalid command usage. With `--json`, stdout contains one deterministic JSON report with `valid`, `packageType`, `input`, `packageId`, `assetIds`, `warnings`, and structured `errors`. Folder inputs reject symbolic links and enforce a 20 MB total size, an 8 MB per-file size, and the same package-specific entry limits as ZIP inputs (16 plant, 32 cutout monster, 64 universal/stage).

## JSON Schemas and examples

The producer-facing contracts are published as JSON Schema Draft 2020-12:
- [Universal content package schema](../web/schemas/universal-package.schema.json)
- [Universal stage package schema](../web/schemas/universal-stage-package.schema.json)
- [Valid and invalid manifest examples](../web/schemas/examples/)

The schemas close object fields and are checked against runtime component, capability, and stage vocabularies in CI. Run `npm run package:schema:check` from `web/` to verify schema drift and the valid/invalid examples. Runtime validation remains authoritative for cross-references, actual resource bytes, compatibility, and verified capability support.

## Studio field ownership and safe reimport

Imported records carry `fieldMeta.version = 1`. It records the owner of producer fields, Studio-authored fields, and shared paths such as `universalPackage.manifest.components`. It also stores `producerBaseline`, the last producer values accepted by Studio.

When a package is reimported, Studio performs a three-way merge using the previous producer baseline, the current registry record, and the incoming package:
- If Studio has not changed a value since the baseline, the incoming producer value is applied.
- If the producer has not changed a value since the baseline, the current Studio value is preserved.
- Independent changes to separate object properties are merged recursively.
- Arrays are treated as atomic values. If both sides changed the same array, the import is blocked rather than guessing how to combine it.

Studio-owned fields such as combat settings, animation profiles, FX profiles, and effect anchors are retained. Asset type and external identity are producer-owned; display name, preview/resource paths, frame layout, and the universal package manifest are shared because both the producer and Studio can edit them. Universal component data is shared because Studio authoring can edit it.

A same-field conflict returns HTTP 409 with code `STUDIO_WRITE_CONFLICT` and structured `conflicts[].field` paths plus bounded Studio/package value summaries. The Studio import screen lets the user choose `studio` or `producer` for every conflict. Choices are accepted only for paths that are still conflicted and are bound to a SHA-256 fingerprint of the current asset; if the asset changes after review, the retry returns `STUDIO_CONFLICT_STALE` and requires a fresh review. Invalid or stale choices are rejected. The importer performs no resource writes and does not save a new registry record while any conflict remains. Existing records without `fieldMeta` are handled conservatively: changed values that cannot be compared to a known producer baseline are conflicts, not permission to overwrite Studio data.

## Runtime capability status

The following capability types are wired to existing trusted BattleScene adapters:

- `melee-attack`
- `projectile-attack`

The following capability types are currently schema-valid but are **not** claimable as runtime-supported:

- `area-attack`
- `status-effect`
- `health`
- `targeting`
- `mount`
- `vehicle`
- `attachment`
- `movement`
- `weapon`

An isolated package is rejected when it declares an unimplemented capability. Mount, vehicle, independent weapon, and universal attachment composition require a later trusted adapter; they are not simulated by preview-only data.

## Universal stage package

```json
{
  "packageFormat": "fvm-universal-stage-package",
  "packageVersion": 1,
  "schemaVersion": "1.0",
  "metadata": { "id": "stage-example", "name": "Example Stage" },
  "stage": {
    "version": 1,
    "stages": {
      "1": {
        "monsters": [],
        "plants": [],
        "background": "/assets/backgrounds/farm-battlefield-clean.svg",
        "published": false,
        "monstersConfigured": true,
        "plantsConfigured": true
      }
    }
  }
}
```

Stage packages use the existing `validateStageEncounterConfig` contract and existing asset-reference checks. They do not publish or change production state.
