# FX Studio workspace integration

The original FX Studio editor is exposed inside the private Studio at `/studio/fx-kit`. The original authoring UI is retained in an isolated same-origin iframe so its draggable emitter markers, complete control panel, unit preview, presets, import/export dialog, and local draft store remain intact without being mixed into the battle HUD.

## Runtime boundary

- The workspace uses the project's Phaser 3.90 line; it does not load the kit's bundled Phaser 4.2.1 runtime.
- The editor's built-in atlas and unit roster are demonstration content from the supplied kit. They are isolated from the FarmVsMonsters asset registry and never overwrite game assets.
- Users can load their own atlas image, atlas JSON, and units JSON in the original editor.
- Original editor settings are stored in browser localStorage and can be exported as `fx_profiles.json`.
- On an individual game asset, the existing Studio FX profile importer converts supported whole-sprite movement and attack settings into the native skeletal rig format and saves a draft revision.

## Remaining integration boundary

This workspace makes the complete original authoring surface available inside Studio, but its original profile store is still browser-local. Direct save/load against the authenticated Studio asset registry, automatic discovery of the selected game asset's sprite sheet, and runtime mapping of the full dust/smoke/projectile trail/impact profile are separate integration tasks. Do not describe those capabilities as complete until they are implemented and covered by tests.

The original Phaser `Unit`, `FXSystem`, and `ProjectileSystem` are not started inside battle scenes. FarmVsMonsters continues to own the live battle runtime and its pooled VFX/Projectile systems; this avoids two update loops and two sources of truth.