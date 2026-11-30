# FX Studio kit integration

## Integration decision

The supplied kit is not copied as a second Phaser runtime. FarmVsMonsters already owns Phaser 3.90, a Studio-authored skeletal animation format, a cross-fading animation state machine, pooled VFX infrastructure, and the EffectDirector/library. Copying the kit's Phaser 4.2.1 bundle, Unit/FXSystem/ProjectileSystem, standalone HTML editor, or sample atlas would duplicate those systems and split asset persistence.

## What is integrated

- `game/studio/fxKitAdapter.mjs` converts the kit's whole-sprite procedural motion presets into the native skeletal-rig profile contract.
- It produces looping idle/move clips and one-shot attack/hit/death clips on a single root bone that references a separately registered Studio image asset. The part asset must be different from the rig-owning asset, matching the existing Studio dependency validation.
- The result is validated by the same `createSkeletalRigProfile` schema used by Studio and rendered by the existing Phaser 3.90 skeletal rig.
- Attack presets `lob`, `shoot`, `thrust`, `whip`, `swing`, `smash`, and `ram` are supported.

## Deliberately not copied

- Phaser 4.2.1 vendor bundle: the project is pinned to Phaser 3.90.
- Sample atlas, sample units and sample FX profiles: they refer to unrelated example characters and must not overwrite game assets.
- Standalone `fx_studio.html` and its localStorage store: Studio already persists through the authenticated asset registry and GitHub/local storage drivers.
- `Unit`, `FXSystem`, and `ProjectileSystem`: the game already has skeletal animation, projectile trajectories, VFXManager, EffectDirector, pooling, quality budgets, and effect profiles. Keeping one runtime avoids duplicate update loops and inconsistent state.

## Validation

Run `npm test -- --test-name-pattern=FX` from `web/` for the targeted test, or `node --test tests/studio-fx-kit-adapter.test.mjs`. The converter does not change combat values, health, cooldowns, projectile damage, or stage data.
