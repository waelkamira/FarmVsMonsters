# Farmer sprite-sheet cleanup

The cleanup utility is intentionally conservative and never overwrites its input.

## Run

From the repository root:

```powershell
python -m pip install Pillow
python web/scripts/clean-farmer-spritesheet.py
```

The default target is `web/public/assets/characters/farmer/farmer-plant.png`,
with a 6-column grid of 180×360 frames. The tool writes a separate
`.cleaned.png`, a contact-sheet preview, and a JSON report.

## Removal rule

A connected alpha component is removed only when BOTH conditions hold:

- Its area is no greater than `--max-edge-speck-area` (default 48 pixels).
- Its bounding box touches the configured edge band of its own frame.

The component scan is performed independently inside each frame. It cannot
borrow pixels from a neighboring frame. Larger components and small components
away from frame edges are preserved. If a character limb or body part is
connected to the main silhouette, it remains part of that connected component
and is not treated as a detached speck.

## Review before replacing an asset

Open the generated contact-sheet preview and inspect every frame, especially
the first and last. Check the JSON report for each removed component and its
bounding box. Do not replace the original sprite sheet unless the preview
confirms that only detached edge artifacts were removed.

## Regression tests

```powershell
python -m pip install Pillow
python -m unittest web.tests.test_farmer_spritesheet_cleaner
```

The tests cover removal of tiny detached edge artifacts, preservation of a
small detached interior detail and a larger edge-connected shape, strict
separation of neighboring frame boundaries, and refusal to guess when the
sheet dimensions do not divide evenly into the declared frame grid.

## Extracting the newly spaced sprite sheets

For the revised farmer artwork, use the gutter-aware extractor rather than the
legacy fixed-cell cleaner:

```powershell
python -m pip install Pillow
python web/scripts/extract-farmer-frames.py "path/to/farmer-sheet.png"
```

The extractor detects frame rows and columns from transparent gutters. Narrow
transparent slits smaller than 8px are merged, so internal gaps in a drawing do
not split a frame; authored separators should be at least 8px wide (the agreed
target is 16px).
It writes numbered PNGs, `contact-sheet.jpg`, and `frames.json` into a new
output folder. Each output is 512×512, with at least 16px transparent padding
and a shared scale within that source sheet. The source PNG is never changed.

The shared baseline is aligned to y=496. Inspect the contact sheet and JSON
before integrating. If any frame touches another because the source does not
have a full transparent gutter, stop and correct the source layout rather than
guessing boundaries. The legacy cleaner above remains for its original fixed
grid use only.

### Keep every animation at the same visual scale

Process the idle sheet first. Its report prints a `Shared scale` value. Pass
that exact value to every other action sheet:

```powershell
python web/scripts/extract-farmer-frames.py "farmer-idle.png"
python web/scripts/extract-farmer-frames.py "farmer-run.png" --scale 0.12345678
python web/scripts/extract-farmer-frames.py "farmer-plant.png" --scale 0.12345678
```

Replace the example number with the value printed by the idle extraction.
This keeps the same source-pixel-to-output-pixel scale across idle, walk, run,
plant, uproot, attack, collect, hurt, jump, and death. The tool refuses a scale
that would clip a frame; it never silently shrinks one action independently.
Use the same scale for all sheets created from the same-resolution art export.

### Phaser-ready output

In addition to the individual PNG frames and contact sheet, extraction now
writes `farmer-animation-strip.png`: a horizontal strip of 512x512 cells with
no gutters. The accompanying `frames.json` records the exact Phaser settings:

```js
this.load.spritesheet("farmer-plant-review", "/path/farmer-animation-strip.png", {
  frameWidth: 512,
  frameHeight: 512,
  margin: 0,
  spacing: 0,
});
```

Keep the generated strip as a review artifact first. Do not replace the live
`farmer-plant.png` until the contact sheet confirms the frame order, crop,
and pose timing.


## Connected-component farmer frame candidates

The review-only extractor `build-farmer-frame-candidates.py` is used for the
currently compromised source sheets. It isolates alpha-connected poses rather
than cutting fixed rectangular cells through adjacent characters. It writes
separate candidate strips and contact sheets; it never edits source or runtime
assets.

Reviewed candidate layout:
- Attack: 6 frames, assembled from four isolated poses in the current attack
  source and two isolated follow-through poses from the alternate attack export.
  The merged two-pose component is deliberately excluded.
- Hit: 6 isolated poses.
- Death: 6 isolated poses.
- Jump: 5 motion/landing poses; the initial standing setup pose is excluded,
  while the source's vertical jump offsets are preserved.
- Collect: 6 isolated poses; detached edge fragments are excluded.

All candidate cells are 292px wide. Attack, hit, death, and collect cells are
292×430; jump cells are 292×720. The source-pixel scale remains 1:1, and
non-jump poses share a bottom baseline with 16px padding. The jump sequence
preserves the source vertical offset relative to its ground reference.

The candidate contact sheets and provenance report must be reviewed before
promoting any candidate strip to a runtime asset. Original source PNGs remain
in `شخصيات/farmer` for recovery. Do not register the farmer or assign it to
Stage 1 until all action sheets are accepted.


## Runtime promotion and jump anchoring

After the candidate contact sheets passed visual review and the candidate/runtime
quality checks passed, the five reviewed strips were promoted to the existing
runtime paths. The generated asset manifest and audit now use 292×430 cells for
attack, hit, death, and collect, and 292×720 cells for jump. The source PNGs
remain untouched under `شخصيات/farmer`.

BattleScene measures visible alpha bounds for each pose. Non-jump actions keep
their visible feet on the common ground anchor. Jump frames use a fixed cell
ground origin instead of re-anchoring to each frame's visible bottom; this
preserves the vertical lift authored into the jump strip.


Frame counts, cell dimensions, padding, and the jump ground reference are
centralized in `web/game/visuals/farmer-frame-config.json`. The candidate
extractor, manifest updater, asset-manifest override builder, and regression
tests read that same configuration.

Use `update-farmer-frame-manifest.mjs` when promoting these five runtime
sheets. It updates only the existing farmer records and totals in the curated
manifest/audit; do not run the full asset inventory builder for this targeted
change, because the curated runtime contract intentionally excludes unrelated
asset groups.
