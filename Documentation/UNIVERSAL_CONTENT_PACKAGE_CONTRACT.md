# Universal Content Package Contract

## Scope

This is the official versioned package contract for generated FarmVsMonsters content. It extends the existing Studio registry and package import pipeline. It does not add a second asset registry, Phaser runtime, FX Studio, or battle loop.

## Security

- Package files are untrusted data.
- ZIP paths are traversal checked and entry sizes are bounded.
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
    "packageId": "example-complex-rider",
    "name": "Example Complex Rider",
    "description": "Synthetic mounted enemy example"
  },
  "assets": [
    {
      "id": "example-complex-rider",
      "type": "monster",
      "name": "Example Complex Rider",
      "previewResourceId": "rider-preview",
      "componentIds": ["rider-rig", "rider-mount", "rider-melee", "machine-ranged", "rider-projectile"]
    }
  ],
  "components": [
    { "id": "rider-rig", "type": "RigComponent", "config": { "rigId": "rider-rig", "root": { "x": 0, "y": 0 } } },
    { "id": "rider-mount", "type": "MountComponent", "config": { "mountId": "machine-mount", "riderAttachmentId": "rider-seat", "passengers": 1 } },
    { "id": "rider-melee", "type": "MeleeComponent", "config": { "range": 180, "damage": 35, "cooldownMs": 1800 } },
    { "id": "machine-ranged", "type": "RangedAttackComponent", "config": { "projectileId": "machine-bolt", "weaponAttachmentId": "machine-muzzle", "cooldownMs": 2200, "damage": 24 } },
    { "id": "rider-projectile", "type": "ProjectileComponent", "config": { "projectileId": "machine-bolt", "resourceId": "machine-bolt-image", "speed": 520, "range": 700, "collisionRadius": 22, "trajectory": "straight" } }
  ],
  "capabilities": [
    { "id": "rider-melee-primary", "type": "melee-attack", "componentId": "rider-melee", "config": { "range": 180, "cooldownMs": 1800, "damageMultiplier": 1, "attachmentId": "rider-hand" } },
    { "id": "machine-ranged-primary", "type": "projectile-attack", "componentId": "machine-ranged", "config": { "projectileAssetId": "machine-bolt", "speed": 520, "range": 700, "cooldownMs": 2200, "damageMultiplier": 0.8, "attachmentId": "machine-muzzle" } },
    { "id": "machine-mount", "type": "mount", "componentId": "rider-mount", "config": { "riderAttachmentId": "rider-seat", "passengers": 1 } },
    { "id": "machine-vehicle", "type": "vehicle", "config": { "weaponAttachmentIds": ["machine-muzzle"], "movementId": "machine-movement" } },
    { "id": "machine-movement", "type": "movement", "config": { "mode": "ground", "speed": 55 } }
  ],
  "relationships": [
    { "type": "mounts", "parentId": "example-complex-rider", "childId": "example-machine", "attachmentId": "rider-seat" },
    { "type": "weapon-attached", "parentId": "example-machine", "childId": "machine-cannon", "attachmentId": "machine-muzzle" }
  ],
  "resources": [
    { "id": "rider-preview", "path": "preview.png", "type": "image", "required": true, "format": "png", "role": "preview" },
    { "id": "machine-bolt-image", "path": "resources/machine-bolt.png", "type": "image", "required": true, "format": "png", "role": "projectile" }
  ],
  "dependencies": [],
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
