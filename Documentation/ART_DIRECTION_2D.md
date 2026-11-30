# Farm Vs Monsters — 2D Art Direction

## Approved visual direction

The approved direction is **hand-drawn 2D cartoon art inspired by the visual language of the original Plants vs. Zombies**, not a 3D/low-poly style.

This is an original game. Use the reference for broad visual qualities only; do not copy protected Plants vs. Zombies characters, sprites, UI, backgrounds, names, or animations.

## Character design
- Plants and monsters are expressive illustrated characters with readable silhouettes.
- Use exaggerated faces, clear eye direction, readable mouths, and playful comic expressions.
- Shapes should feel organic and slightly exaggerated, not geometric primitives.
- Keep outlines clean and consistent; use soft painted shading and controlled highlights.
- Each unit needs a distinct silhouette that remains readable at normal gameplay scale.
- Monster designs should be humorous and slightly spooky rather than realistic or graphic.

## Palette and rendering
- Rich garden greens, warm soil browns, sunny yellows, and selective saturated accent colors.
- Painted gradients and soft highlights; avoid flat vector-only fills and hard low-poly facets.
- Use consistent light direction and outline thickness across characters, props, and environment.
- Keep gameplay backgrounds lower in contrast than foreground units.

## Animation
- Plants are planted defensive units: they never use locomotion or Walk cycles. Their sprite sheets focus on Idle, Attack, Hurt, Block/impact, Death, and plant-specific Special frames.
- Every plant attacks according to its own biology and weapon identity through a distinct projectile prefab/sprite (for example, a cactus launches thorns from its mouth). Do not give every plant the same generic projectile.
- Monsters are the advancing lane units and need readable Walk, Attack/eating, Hurt, and Death animations.
- The playable caveman farmer is the mobile human defender; he moves around the farm and attacks monsters with his club.
- The princess is a protected story character positioned at the far end near the farmhouse, behind the defensive field.
- Effects (projectiles, impact, dust, reward pickups) should be illustrated 2D sprites.

## Camera and gameplay readability
- Battle presentation is a side-view 2D lane/grid layout with clear rows and columns.
- The farm hub should also use illustrated 2D environments and sprite characters.
- Use the Phaser 3 camera, scene display objects, sprite textures, depth ordering, and input/physics systems.
- Avoid mixing primitive 3D stand-ins into final gameplay scenes.

## Technical migration policy
- Existing economy, progression, crop, animal, production, storage, and market domain logic can be retained where it is presentation-independent.
- The existing 3D battle controllers and generators are legacy prototypes, not the approved visual target.
- New battle presentation code belongs in the Phaser 3 runtime under `web/`, using Phaser display objects, animations, scene-level grid/placement/combat systems, and the shared Studio data contracts.
- Do not call the project visually complete until original sprite assets, animation frames, backgrounds, UI art, and effects have been created and reviewed.
- Verify the active Next.js + React + Phaser 3 implementation with focused Node tests, ESLint, a production build, and browser playtesting before calling the game playable.


## Definitive motion constraints
- Plants remain anchored to their exact planting cell. Their idle loop is slow breathing with subtle leaf/body motion; only the mouth, arms, or other attack anatomy moves during attacks.
- Monsters use a slow, heavy, awkward walk in early stages: alternating footfalls, slight torso/head sway, and loose arm swing. Increase speed gradually over successive waves; do not make the baseline monsters sprint.
- The caveman is a planter/farm caretaker first. His club attack animation and damage are enabled only after the last living defensive plant has died. Replanting a defender disables club combat immediately.
- These constraints are gameplay rules as well as animation requirements and must be preserved when replacing placeholder graphics with sprite sheets.
