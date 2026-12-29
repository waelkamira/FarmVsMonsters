# Monster Catalog

## Implemented ordinary monster

- **Monster 01** — the sole currently approved ordinary enemy and the canonical ordinary enemy for Stage 1.
- Artwork: `web/public/assets/characters/monsters/01/01.png`.
- The original 3×4 sprite sheet is restored as a Studio-managed asset with ID `01`; it uses the supported `standard` combat archetype rather than the retired `monster-01` runtime archetype.
- Its restored lifecycle state is `testing`, not published. It must complete the current Studio monster test lifecycle before release.
- It uses the shared ordinary-enemy movement, plant-blocking, bite, damage, freeze, and defeat rules.
- Stage 1 uses Monster 01 exclusively across five waves of 3, 5, 6, 7, and 9 enemies (30 total). The stage remains unpublished until its plants, monster, and assigned farmer all pass the release gate.

Future monsters are not considered implemented, playable, spawnable, or available in the Studio base-archetype selector until their own approved artwork, behavior, combat profile, and tests are delivered.
