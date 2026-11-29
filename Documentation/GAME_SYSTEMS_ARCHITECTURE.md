# FarmVsMonsters — Game Systems Architecture

## Active runtime

- Next.js + React provide the browser application shell and player-facing screens.
- Phaser 3 owns the active gameplay scene, world rendering, input-to-gameplay interaction, combat entities, and battle timing.
- Shared gameplay rules should remain in framework-independent modules under `web/game/rules/` where practical.
- Asset loading and lifecycle are coordinated through `web/game/services/assetManager.mjs`.
- Combat presentation effects are orchestrated by `web/game/vfx/VFXManager.mjs`, with presets and adaptive quality profiles under `web/game/vfx/`.
- Legacy engine project files have been removed; Phaser in `web/` is the only supported runtime.

## System boundaries

| System | Responsibility | Must not own |
|---|---|---|
| App shell | Routing, localization, menus, browser lifecycle | Combat simulation |
| Battle scene | Compose battle systems and render current state | Persistent account authority |
| Combat rules | Deterministic placement, targeting, damage, wave and outcome decisions | Phaser display objects |
| Plant definitions/runtime | Plant identity, stats, cooldowns, attacks and visuals | Monster wave orchestration |
| Monster definitions/runtime | Archetypes, movement, attacks, health and death | Farm economy |
| Progression rules | Unlocks, rewards, discoveries and stage gates | UI-only state |
| Farm system (planned) | Plots, growth, harvest, buildings and farm resources | Battle frame loop |
| Asset manager | Load groups, track references, release owned resources | Gameplay balance |
| VFX manager | Compose sprite-sheet cues, particle bursts, procedural shapes and optional Post-FX; adapt quality to frame time | Damage, status rules, combat outcomes |
| Persistence adapter | Versioned save/load and migration | Rendering |
| Analytics adapter (planned) | Privacy-conscious gameplay events and performance signals | Authoritative game state |

## Data flow

1. UI/input expresses a player action.
2. Gameplay rules validate the action and produce a result/event.
3. Runtime systems apply the result to the current scene.
4. Progression rules calculate unlocks and rewards.
5. Persistence stores versioned progress through one adapter.
6. Analytics records non-sensitive events without becoming a gameplay dependency.

## Engineering rules

- Keep pure rules testable without Phaser wherever possible.
- Avoid placing all new farm, collection, and social logic inside `BattleScene.js`.
- Use stable IDs for plants, monsters, stages, items, and buildings.
- Separate permanent farm currency from temporary battle energy.
- Treat reward granting and save updates as one logical transaction in the persistence layer.
- Version save data and test migrations before changing its schema.
- Load assets by group/need; release only resources owned by the manager and no longer referenced.
- Avoid duplicate asset keys and implicit key renames.
- Record sprite-sheet source dimensions and frame layout before choosing frame sizes.
- Keep UI display scaling separate from source sprite dimensions.
- VFX are presentation-only: never apply damage, freeze duration, or status logic inside VFX modules.
- Sprite-sheet effects are opt-in by registered asset/animation key; missing sheets fall back to procedural visuals.
- Particle counts and concurrent effects must respect the active adaptive quality profile. Optional Post-FX must fail safely on unsupported renderers.
- Keep social features asynchronous initially; real-time networking requires a separate product and technical justification.

## Feature completion contract

A feature is complete only when:
- Its design and dependencies are documented.
- Its code is integrated into the active Phaser/Next.js project.
- Relevant automated tests pass.
- The feature is exercised in Chrome on Windows at representative screen sizes.
- Save/reload behavior is verified when the feature changes persistent state.
- Asset load and memory behavior are checked when the feature adds assets.
- The build log records what changed and what remains limited.


## Hybrid character animation (incremental)

The active Phaser runtime keeps Sprite Sheet animation as the compatibility baseline and adds an optional versioned skeletal/cutout profile. The pure profile evaluator lives in `web/game/studio/skeletalAnimation.mjs`, with a Phaser Container adapter in `web/game/studio/phaserSkeletalRig.mjs`; it validates the bone graph and references, samples keyframes, composes hierarchical transforms, and resolves attachment/hitbox transforms. Studio asset records preserve this profile through revision snapshots, cloning, and restore. Published catalogs carry the rig profile and descriptors for its referenced bitmap-part assets.

The evaluator does not render Phaser objects or own combat rules. BattleScene and the Studio editor consume the same evaluated pose for visible parts, weapon/projectile attachments, and hitboxes. World-space hitboxes transform their four corners through the complete parent transform, so non-uniform scale and rotation preserve exact polygon geometry. Assets without a rig profile continue through the existing Sprite Sheet animation path unchanged.

## Hybrid animation runtime wiring — 2026-11-22

The optional rig profile is now consumed by BattleScene for Studio-authored plants and monsters. Referenced part textures are loaded from published/testing catalog descriptors, converted to Phaser frames, and rendered through the skeletal Container adapter. Assets without a rig profile keep the existing Sprite Sheet/static renderer.

BattleScene drives idle/move/attack/hit/death/frozen clips through the skeletal animation controller, including bounded cross-fades. Projectile plants with rigs require a muzzle attachment; projectile spawn offsets are calculated from that animated attachment. Rig attack/hurt boxes are consulted for custom melee, bite, and projectile hits when both sides expose the relevant hitboxes. Hitbox pairs use convex-polygon SAT, and projectile circles are tested against each transformed hurtbox polygon. Freeze/thaw pauses or uses a frozen clip and restores the previous state.

This is source integration only. The automated checks have not reached a runner and live browser verification remains required before calling the system complete.
