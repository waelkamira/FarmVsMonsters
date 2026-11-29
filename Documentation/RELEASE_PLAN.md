# Release Plan — Farm Vs Monsters

## Active delivery target
- Ship the 2D Phaser game hosted by Next.js from `web/`.
- Treat Android as a packaging target for the completed web game; do not rewrite gameplay in another engine.
- Keep Studio as the content factory and validate that published stage data is consumed by Phaser.

## Release gates
1. **Content readiness:** required plants, monsters, backgrounds, animations, and effects exist in the production catalogs.
2. **Stage readiness:** each released stage has a complete plant roster, configured waves, valid spawn timings, and no missing asset references.
3. **Gameplay readiness:** placement, combat, blocking, energy collection, wave transitions, victory, defeat, and restart work end to end.
4. **Device readiness:** verify landscape mobile layout, touch input, memory use, loading time, and frame rate on representative Android devices.
5. **Account readiness:** server-owned progression and secure player data are enabled before cloud progression is advertised.
6. **Release readiness:** tests, lint, production build, and browser/device playthroughs pass; production changes are reviewed before promotion.

## Publishing policy
- Local Studio development edits local game data.
- Publishable changes are synchronized to the review branch and promoted through a pull request.
- Do not write stage or asset data directly to the production branch from the Studio UI.
