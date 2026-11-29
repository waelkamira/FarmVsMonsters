# AI Art Asset Pipeline — Phaser

## Approved handoff
1. Create a consistent character or plant concept with a fixed camera, composition, scale, and facing direction.
2. Generate short motion clips for the required states (idle, walk/run, attack, hurt, death) when motion generation is appropriate.
3. Extract frames and remove the temporary background to produce transparent PNG frames.
4. Review frame consistency and trim transparent bounds while preserving a stable pivot.
5. Pack approved frames into PNG sprite sheets or Phaser atlas assets with JSON metadata.
6. Upload the resulting `phaser_output` assets through Studio, preview them in the character workbench, and test them in Phaser.
7. Publish the approved asset through the Studio release workflow.

## Asset requirements
- Preserve a consistent character silhouette, scale, orientation, and pivot across every frame.
- Keep projectiles separate from the character sheet when they have independent trajectories or rotation.
- Store explicit frame counts, dimensions, animation states, and timing metadata.
- Avoid duplicate copies of source artwork and generated thumbnails.
- Use transparent PNGs for runtime sprites; do not ship temporary chroma backgrounds.

## Validation
- Confirm idle and movement loops do not drift.
- Confirm attack frames align with the projectile spawn point.
- Confirm hurt and death states are readable at mobile scale.
- Confirm effect frames and overlays do not change the character's silhouette unexpectedly.
- Confirm the asset manifest, Studio catalog, and Phaser runtime resolve the same source files.

The active runtime is Phaser 3 in `web/`; no Unity or Godot import pipeline is part of the project.
