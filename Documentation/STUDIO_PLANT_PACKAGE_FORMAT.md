# Studio Plant Package Format

The Studio plant package importer accepts a ZIP archive containing exactly these three files, either at the ZIP root or one folder below it:

- `manifest.json`
- `preview.png`
- `plant-def.json`

The archive is limited to 20 MB; each uncompressed entry is limited to 8 MB. `preview.png` must be a transparent 512×512 PNG. The importer does not execute scripts from the archive.

## manifest.json

```json
{
  "packageVersion": 1,
  "schemaVersion": 1,
  "assetType": "plant",
  "assetId": "sunflower",
  "files": {
    "preview": "preview.png",
    "definition": "plant-def.json"
  }
}
```

## plant-def.json

```json
{
  "assetType": "plant",
  "id": "sunflower",
  "name": "Sunflower",
  "rows": 3,
  "columns": 3,
  "frameCount": 9,
  "animationProfile": {
    "idle": { "startFrame": 0, "endFrame": 0, "fps": 6, "loop": true },
    "move": { "startFrame": 0, "endFrame": 8, "fps": 10, "loop": true },
    "attack": { "startFrame": 0, "endFrame": 8, "fps": 12, "loop": false }
  },
  "combat": {
    "behavior": "energy",
    "energyCost": 50,
    "hp": 150,
    "cooldownMs": 1800,
    "energyAmount": 15,
    "energyIntervalMs": 12000,
    "sizePercent": 100
  }
}
```

Plant IDs must be lowercase slugs containing letters, digits, and hyphens, up to 64 characters. Sprite grids must contain 1–24 frames and have enough cells for the declared frame count. Animation clips use zero-based frame indices.

Supported combat behaviors are `melee`, `blocker`, `contact`, `energy`, and `projectile`. Projectile plants must specify `projectileAssetId` in `combat`, referencing an existing, non-archived Studio asset of type `plantProjectile`. The importer resolves that ID to the saved projectile record; it does not accept an arbitrary file path.

Successful imports are saved as local Studio drafts. Replacing an existing plant requires the explicit replace option and records the previous revision. Publishing remains a separate Studio lifecycle action.
