# Standard Rig Runtime

This is the first implementation layer for the reusable character-rig plan. It extends the existing skeletal profile contract and Phaser renderer; it does not create a second animation engine.

## Runtime modules

- `web/game/studio/standardRigTemplates.mjs`: stable skeleton templates and a factory that maps a character's part asset IDs to template slots.
- `web/game/studio/skeletalAnimation.mjs`: existing validated JSON rig contract, keyframe evaluator, attachment and hitbox transforms.
- `web/game/studio/animationStateMachine.mjs`: existing clip controller and transition blending.
- `web/game/studio/phaserSkeletalRig.mjs`: existing Phaser container renderer.
- `web/game/studio/characterStatusEffects.mjs`: data-only timed status controller. It reports damage events and movement/action restrictions; the battle simulation remains responsible for applying HP changes.

## Standard templates

| ID | Intended use | Core structure |
| --- | --- | --- |
| `humanoid` | Bipedal monsters and farmers | Pelvis, torso, head, paired arms/hands and legs/feet |
| `rider` | Mounted monsters | Humanoid rider plus a separately animated mount subtree |
| `plant_stem` | Plants with a flexible stem | Root, stem, head and paired leaves |
| `plant_static` | Traps, walls and near-static plants | Root and body |

Each template supplies `idle`, `walk`, `attack`, `hurt`, and `die` clips, plus runtime aliases `move`, `hit`, and `death` (and a held `frozen` pose) because existing battle callers use those legacy state IDs. The aliases share the same authored motion rather than requiring duplicate animation authoring. Templates also expose stable attachment IDs where relevant. The factory can bind image assets by semantic slot, for example `head`, `torso`, `arm_front`, or `leaf_front`. Equipment can be supplied independently at `hand_front`, `hand_back`, `head_top`, and `mount_front`; each item becomes a child bone of its attachment anchor and is therefore rendered by the same Phaser rig hierarchy. Part and equipment descriptors accept pixel-space `pivot: {x, y}` values; these must be authored against the actual source image dimensions so rotations occur at the shoulder, elbow, wrist, hip, knee, or grip rather than at an arbitrary image corner. A missing part remains an empty bone; this allows different silhouettes to reuse the same rig.

## Character definition example

```js
import { createCharacterRigDefinition } from "../studio/standardRigTemplates.mjs";
import { createSkeletalAnimationController } from "../studio/animationStateMachine.mjs";

const ogre = createCharacterRigDefinition({
  id: "ogre-axe-01",
  rig: "humanoid",
  parts: {
    head: { assetId: "ogre-head", pivot: { x: 48, y: 82 } },
    torso: "ogre-body",
    arm_front: "ogre-front-arm",
    hand_front: "ogre-front-hand",
    leg_front: "ogre-front-leg"
  },
  equipment: {
    hand_front: { assetId: "stone-axe", x: 8, y: 4, rotation: -12, pivot: { x: 20, y: 8 } },
    head_top: { assetId: "straw-hat" }
  },
  motion: { speedMul: 0.8, amp: 1.15 },
  stats: { hp: 300, speed: 30 }
});
const animator = createSkeletalAnimationController(ogre.rigProfile, "idle");
animator.setState("walk");
const pose = animator.update(16);
```

`speedMul` adjusts non-idle clip duration (lower means slower); `amp` scales authored procedural keyframe rotation. Character-specific clip overrides can be passed as `motion.idle`, `motion.walk`, and so on.

## Status effects

```js
import { createCharacterStatusEffects } from "../studio/characterStatusEffects.mjs";

const statuses = createCharacterStatusEffects({
  onEvent: (event) => {
    if (event.type === "damage") applyHitPointsDamageToCombatant(event.amount);
  }
});
statuses.apply("freeze", { durationMs: 1800 });
statuses.apply("poison", { durationMs: 5000, tickMs: 1000, damagePerTick: 4 });
const step = statuses.update(deltaMs);
```

Supported effects: `freeze`, `burn`, `poison`, `shock`, and `slow`. Freeze and shock block movement and attacks. Burn removes freeze when applied. Slow uses strongest-value stacking; other effects refresh their duration. The controller does not own HP, Phaser particles, or gameplay state, keeping those concerns outside the reusable status data layer.

## Integration rules

1. Keep the existing Sprite Sheet state runtime as a supported fallback.
2. Keep the rig profile version at `1` until a deliberate migration is introduced.
3. Keep asset IDs as references; do not duplicate image bytes in character definitions.
4. Only use the standard templates where their topology matches. Unusual anatomy can continue to use a custom rig profile.
5. The template factory is the runtime foundation; a Studio/FX Studio editor should be built on top of it in a later phase.

## Roadmap

1. Runtime contracts and standard templates (this change).
2. Validate a humanoid character with equipment attachments without changing template code.
3. Validate a plant using `plant_stem`.
4. Add standard-template creation and per-bone part assignment to the existing FX Studio Rig editor (initial editor integration).
5. Extend editor support for equipment editing, status-effect preview, and one-click character JSON import/export.
6. Add atlas generation and optional baked sprite sheets for high-density crowds.
