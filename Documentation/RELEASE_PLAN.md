# Release Plan

The only supported game runtime is Next.js + React + Phaser 3 in `web/`. Unity and Godot project trees are retired and removed.

1. **Foundation:** keep Studio, shared game data, asset manifests, and Phaser runtime aligned.
2. **Mobile-first vertical slice:** validate the first stage, plant selection, placement, five-wave combat, victory/defeat, and rewards on representative phones.
3. **Content production:** complete plant and monster state animations, effects, projectiles, backgrounds, and Studio authoring workflows.
4. **Progression:** connect stage unlocks, player inventory, farm progression, and reliable save/restore.
5. **Quality gate:** run automated tests, lint, production build, browser playtests, and real-device performance/accessibility checks.
6. **Platform packaging:** evaluate Android packaging after the mobile browser experience is stable; iOS remains a later decision.

Do not activate monetization or multiplayer before the single-player loop is stable and validated with players.
