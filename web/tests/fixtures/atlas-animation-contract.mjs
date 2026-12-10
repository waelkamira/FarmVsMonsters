export function texturePackerFixture() {
  return {
    imageDimensions: { width: 64, height: 32 },
    metadata: {
      frames: {
        stand: { frame: { x: 0, y: 0, w: 12, h: 16 }, sourceSize: { w: 20, h: 24 }, spriteSourceSize: { x: 4, y: 5, w: 12, h: 16 } },
        strike: { frame: { x: 12, y: 0, w: 20, h: 20 } },
        recovery: { frame: { x: 32, y: 0, w: 8, h: 12 } }
      },
      animations: {
        idle: { frames: ["stand", "stand"], fps: 8, loop: true },
        attack: { frames: [{ frame: "stand", durationMs: 80 }, { frame: "strike", durationMs: 95 }, { frame: "recovery", durationMs: 170 }], fps: 12, loop: false },
        victory: { frames: ["recovery", "stand"], frameDurationsMs: [140, 220], fps: 10, loop: false }
      },
      meta: { app: "TexturePacker", image: "hero.png", size: { w: 64, h: 32 } }
    }
  };
}

export function customTrimmedFixture() {
  return {
    imageDimensions: { width: 48, height: 16 },
    metadata: {
      file: "trimmed.png",
      fps: 12,
      frame_width: 24,
      frame_height: 24,
      atlas_width: 48,
      atlas_height: 16,
      frames: [
        { x: 0, y: 0, w: 12, h: 16, ox: 6, oy: 4 },
        { x: 12, y: 0, w: 20, h: 12, ox: 2, oy: 8 }
      ],
      states: {
        walk: { count: 2, sequence: [0, 1], loop: true },
        attack: { count: 3, sequence: [1, 0, 1], loop: false }
      }
    }
  };
}
