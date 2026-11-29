# FarmVsMonsters — Phaser 2D Asset Pipeline

This is the approved art handoff for the active Next.js + React + Phaser 3 game in `web/`. Unity and Godot import workflows are retired.

## Art direction
- Original 2D hand-drawn cartoon characters with expressive faces, readable silhouettes, consistent outline weight, lighting, and painted shading.
- Keep the entire character visible and preserve its ground-contact point, facing direction, scale, and proportions across frames.
- Do not copy protected game characters, sprites, names, UI, backgrounds, or animations.

## Character animation handoff
1. Approve one clean character reference before generating motion.
2. Generate state clips such as idle, walk/run, attack, hurt, and death with a fixed camera and consistent framing.
3. For image-to-video generation, use the approved blue key background `#0000FF` where suitable for clean frame extraction.
4. Extract and inspect frames; reject frames with silhouette drift, duplicate poses, camera movement, or broken anatomy.
5. Export transparent PNG frames or a packed sprite sheet plus Phaser-compatible atlas JSON.
6. Keep projectile art separate from character sheets.
7. Upload the resulting `phaser_output` assets through Studio and configure frame dimensions, rows/columns, state names, and playback timing there.

## Runtime contract
- Stable asset IDs are data identifiers; display names and filenames are not runtime identity.
- Studio catalogs and the asset manifest must reference the same canonical source image.
- Phaser must consume the exact animation/effect data authored in Studio. Do not create a second hand-maintained animation configuration.
- Thumbnails show frame zero; Studio's animation workbench previews the complete state.
- Keep source images and extracted frames organized by character and state. Avoid duplicate exports and unused high-resolution copies in the production manifest.

## Acceptance checks
- Verify dimensions, frame count, alpha/background cleanup, facing direction, and ground alignment.
- Preview every state in Studio at gameplay scale and verify transitions and variable frame timing.
- Test the published asset in the real Phaser scene before marking it ready.
- Record any state that is missing or not visually verified; never infer that an upload is playable merely because it exists.
