# Technical Architecture — Farm Vs Monsters

## Active stack
- Next.js 16 and React 19 provide the web application and Studio UI.
- Phaser 3.90 runs the 2D battle gameplay.
- JavaScript modules under `web/game/` contain renderer-independent rules, stage data, asset resolution, and combat simulation.
- Studio is the content factory and the source of truth for stage, plant, monster, animation, and effect data.

## Runtime boundaries
- Studio edits the same structured data consumed by Phaser; avoid parallel configuration stores.
- Local development reads and writes local files under `web/game/data/`.
- Production is read-only for direct file writes. Publishing is performed through a reviewed change to the production branch.
- Asset catalogs and the asset manifest must agree with the files actually present under `web/public/assets/`.

## Gameplay data flow
1. Studio edits stage rosters and content definitions.
2. Stage validation checks references against published plant, monster, and background catalogs.
3. Phaser loads the active stage configuration and only exposes enabled stage content.
4. The shared combat contract and simulation modules define authoritative gameplay values.
5. Tests verify data contracts, stage preparation, and runtime behavior.

## Asset and animation pipeline
- Character artwork is stored as PNG sprite sheets or Phaser atlases.
- Animation state metadata and effect profiles are authored through Studio and consumed by Phaser.
- First-frame thumbnails are derived from canonical source assets; no duplicate thumbnail files are required.
- Generic visual effects remain reusable and are not tied to a single plant identity.

## Repository policy
- The supported game runtime is Phaser in `web/`.
- Legacy Unity and Godot project folders, source files, and engine-specific CI workflows are removed.
- Do not introduce a second game engine or duplicate gameplay implementation.
