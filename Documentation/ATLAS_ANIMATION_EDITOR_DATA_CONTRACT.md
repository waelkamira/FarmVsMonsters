# Atlas Animation Editor — Data Contract (Phase 0)

This document freezes the compatibility contract before UI changes. It is intentionally limited to the existing parser, persisted Studio asset, and Phaser 3.90 runtime.

## Source of truth

- Persisted animation data remains `atlasAnimations`, keyed by arbitrary non-empty animation names.
- Each animation owns an ordered, non-empty `frames` array, `fps`, `loop`, and optional per-frame durations.
- A frame reference is the stable frame name, not a global timeline position.
- Frame references may repeat inside one animation and may be shared by multiple animations.
- Removing an animation removes only that animation entry. It must not delete atlas frame records or mutate other animations.
- Atlas frame geometry and trim metadata remain owned by `atlasFrames`; editing animation order must not modify them.
- The parser and `validateAtlasStudioData` remain the validation boundary. Empty persisted animations and missing frame references are rejected.

## Runtime compatibility

- Phaser definitions continue to be produced by `createStudioAtlasAnimationDefinition` / `getStudioAtlasAnimationDefinitions`.
- Runtime frame order, duplicate references, frame durations, FPS, and repeat semantics must remain unchanged.
- The current Atlas JSON formats and source files are not migrated or rewritten.

## UI-only state (never persisted as animation data)

Selection, drag state, playback controls, zoom, suggestions, validation display, and undo history are transient editor state. The new editor must not introduce persisted `timeline` or `ranges` as a second representation of clip content.

## Phase 0 fixture coverage

The fixture suite covers TexturePacker hash atlases and Custom Trimmed Atlas data, including:
- arbitrary clip names;
- independent clips and shared frame references;
- repeated references inside a clip;
- authored order, FPS, loop, and per-frame durations;
- trim logical size and offsets;
- parser → validator → Phaser-definition compatibility;
- rejection of empty persisted clips and missing frame references.

## Explicit non-goals for Phase 0

No UI, sound cue schema, Phaser preview scene, metadata extension storage, or timeline removal is implemented in this phase. Those are later phases and must not be inferred from these tests.
