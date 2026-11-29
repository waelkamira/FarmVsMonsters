# Platform Specification

## Active implementation
- **Mobile web:** primary player experience; touch-first controls, responsive layout, safe-area handling, and performance budgets for low- and mid-range phones.
- **Desktop web:** supported development and playtest target using mouse and keyboard.
- **Android:** planned packaged target after the mobile browser game is stable and validated.
- **iOS:** future evaluation, not an active release commitment.

## Engineering requirements
- Keep gameplay input device-agnostic behind the Phaser input layer.
- Use touch targets sized for phones and avoid hover-only interactions.
- Handle orientation, browser viewport changes, safe areas, pause/resume, and interrupted sessions.
- Profile decoded texture memory, asset download size, frame time, and battery impact on real devices.
- Load only the assets required by the active stage and release resources safely.
- Do not introduce Unity or Godot dependencies; Phaser in `web/` is the only supported runtime.
