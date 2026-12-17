import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { parseAtlasImport } from "../game/studio/atlasImporter.mjs";
import { validateAtlasImageBytes } from "../game/studio/atlasImageValidation.server.mjs";

const dimensions = { width: 64, height: 32 };

test("fully decodes PNG and WebP Atlas uploads and rejects truncated image payloads", async () => {
  const png = await sharp({ create: { width: 8, height: 6, channels: 4, background: "#35a7ff" } })
    .png().toBuffer();
  const webp = await sharp({ create: { width: 8, height: 6, channels: 4, background: "#35a7ff" } })
    .webp().toBuffer();

  assert.deepEqual(await validateAtlasImageBytes("image/png", png), { width: 8, height: 6, pages: 1 });
  assert.deepEqual(await validateAtlasImageBytes("image/webp", webp), { width: 8, height: 6, pages: 1 });
  await assert.rejects(
    validateAtlasImageBytes("image/png", png.subarray(0, Math.floor(png.length / 2))),
    (error) => error.code === "INVALID_IMAGE_DATA" && /fully decoded/.test(error.message)
  );
  await assert.rejects(
    validateAtlasImageBytes("image/webp", webp.subarray(0, Math.floor(webp.length / 2))),
    (error) => error.code === "INVALID_IMAGE_DATA" && /fully decoded/.test(error.message)
  );
});


function texturePacker(frames, animations) {
  return {
    frames,
    ...(animations ? { animations } : {}),
    meta: { app: "https://www.codeandweb.com/texturepacker", size: { w: 64, h: 32 } }
  };
}

test("imports TexturePacker JSON Hash frames and preserves source metadata", () => {
  const parsed = parseAtlasImport({
    imageDimensions: dimensions,
    metadata: texturePacker({
      idle0: {
        frame: { x: 0, y: 0, w: 12, h: 18 },
        sourceSize: { w: 16, h: 20 },
        spriteSourceSize: { x: 2, y: 1, w: 12, h: 18 },
        pivot: { x: 0.5, y: 0.8 },
        rotated: false,
        trimmed: true
      }
    })
  });
  assert.equal(parsed.format, "texturepacker-hash");
  assert.deepEqual(parsed.frames[0], {
    name: "idle0", index: 0, x: 0, y: 0, width: 12, height: 18,
    sourceSize: { w: 16, h: 20 },
    spriteSourceSize: { x: 2, y: 1, w: 12, h: 18 },
    pivot: { x: 0.5, y: 0.8 }, rotated: false, trimmed: true
  });
});

test("rejects rotated TexturePacker frames that Phaser 3.90 cannot render", () => {
  assert.throws(
    () => parseAtlasImport({
      imageDimensions: dimensions,
      metadata: texturePacker({
        rotatedHero: {
          frame: { x: 0, y: 0, w: 18, h: 12 },
          sourceSize: { w: 16, h: 20 },
          spriteSourceSize: { x: 2, y: 1, w: 12, h: 18 },
          rotated: true,
          trimmed: true
        }
      })
    }),
    (error) => error.code === "UNSUPPORTED_ROTATED_FRAME" &&
      /Phaser 3\.90 does not support rotated texture frames/.test(error.message)
  );
});

test("imports TexturePacker JSON Array frames in their authored order", () => {
  const parsed = parseAtlasImport({
    imageDimensions: dimensions,
    metadata: texturePacker([
      { filename: "walk_2", frame: { x: 20, y: 0, w: 8, h: 9 } },
      { filename: "walk_0", frame: { x: 0, y: 0, w: 12, h: 14 } }
    ])
  });
  assert.equal(parsed.format, "texturepacker-array");
  assert.deepEqual(parsed.frames.map(({ name, index }) => [name, index]), [["walk_2", 0], ["walk_0", 1]]);
});

test("rejects invalid JSON instead of attempting format inference", () => {
  assert.throws(() => parseAtlasImport({ imageDimensions: dimensions, metadata: JSON.parse("{") }), SyntaxError);
});

test("scales packed Phaser and TexturePacker frame geometry when a resized image clips authored coordinates", () => {
  const parsed = parseAtlasImport({
    imageDimensions: { width: 64, height: 32 },
    metadata: {
      frames: {
        hero: {
          frame: { x: 112, y: 20, w: 16, h: 20 },
          sourceSize: { w: 16, h: 20 },
          spriteSourceSize: { x: 2, y: 2, w: 16, h: 20 },
          trimmed: true
        }
      },
      meta: { app: "Phaser", image: "hero.png", size: { w: 128, h: 64 } }
    }
  });
  assert.deepEqual(
    [parsed.frames[0].x, parsed.frames[0].y, parsed.frames[0].width, parsed.frames[0].height],
    [56, 10, 8, 10]
  );
  assert.deepEqual(parsed.frames[0].sourceSize, { w: 8, h: 10 });
  assert.deepEqual(parsed.frames[0].spriteSourceSize, { x: 1, y: 1, w: 8, h: 10 });
});

test("accepts Phaser Atlas metadata with any declared canvas size when frame rectangles fit the actual image", () => {
  const parsed = parseAtlasImport({
    imageDimensions: dimensions,
    metadata: {
      frames: { idle: { frame: { x: 0, y: 0, w: 8, h: 8 } } },
      meta: { app: "Phaser", image: "atlas.png", size: { w: 3200, h: 1600 } }
    }
  });
  assert.equal(parsed.frames.length, 1);
  assert.deepEqual([parsed.frames[0].x, parsed.frames[0].y, parsed.frames[0].width, parsed.frames[0].height], [0, 0, 8, 8]);
});

test("rejects frames extending beyond image boundaries", () => {
  assert.throws(
    () => parseAtlasImport({
      imageDimensions: dimensions,
      metadata: texturePacker({ edge: { frame: { x: 60, y: 0, w: 8, h: 8 } } })
    }),
    /frame "edge" exceeds image bounds/
  );
});

test("allows frames with different dimensions", () => {
  const parsed = parseAtlasImport({
    imageDimensions: dimensions,
    metadata: texturePacker({
      small: { frame: { x: 0, y: 0, w: 8, h: 10 } },
      large: { frame: { x: 8, y: 0, w: 20, h: 18 } }
    })
  });
  assert.deepEqual(parsed.frames.map(({ width, height }) => [width, height]), [[8, 10], [20, 18]]);
});

test("preserves non-contiguous and duplicate animation frame references", () => {
  const parsed = parseAtlasImport({
    imageDimensions: dimensions,
    metadata: texturePacker({
      a: { frame: { x: 0, y: 0, w: 8, h: 8 } },
      b: { frame: { x: 8, y: 0, w: 8, h: 8 } },
      c: { frame: { x: 16, y: 0, w: 8, h: 8 } }
    }, {
      attack: { frames: ["a", "c", "a"], fps: 12, loop: false }
    })
  });
  assert.deepEqual(parsed.animations.attack.frames.map((frame) => frame.frame), ["a", "c", "a"]);
  assert.equal(parsed.animations.attack.loop, false);
});

test("preserves independently timed animation frames", () => {
  const parsed = parseAtlasImport({
    imageDimensions: dimensions,
    metadata: texturePacker({
      first: { frame: { x: 0, y: 0, w: 8, h: 8 } },
      second: { frame: { x: 8, y: 0, w: 8, h: 8 } }
    }, {
      hurt: { frames: ["first", "second"], frameDurationsMs: [75, 240] }
    })
  });
  assert.deepEqual(parsed.animations.hurt.frameDurationsMs, [75, 240]);
});

test("allows a character to provide only a subset of animations", () => {
  const parsed = parseAtlasImport({
    imageDimensions: dimensions,
    metadata: texturePacker({
      spawn0: { frame: { x: 0, y: 0, w: 8, h: 8 } }
    }, {
      spawn: { frames: ["spawn0"], fps: 8 }
    })
  });
  assert.deepEqual(Object.keys(parsed.animations), ["spawn"]);
});

test("imports Phaser Atlas metadata separately from TexturePacker JSON", () => {
  const parsed = parseAtlasImport({
    imageDimensions: dimensions,
    metadata: {
      frames: { hero: { frame: { x: 4, y: 6, w: 18, h: 24 }, rotated: false } },
      meta: { app: "Phaser", image: "hero.png", size: { w: 64, h: 32 } }
    }
  });
  assert.equal(parsed.format, "phaser-atlas-hash");
  assert.deepEqual([parsed.frames[0].x, parsed.frames[0].y, parsed.frames[0].width, parsed.frames[0].height], [4, 6, 18, 24]);
});

test("accepts only explicitly declared Sprite Sheet frame dimensions", () => {
  const parsed = parseAtlasImport({
    imageDimensions: dimensions,
    metadata: { frameWidth: 16, frameHeight: 16, frameCount: 6, animations: { idle: { frames: [0, 2, 0] } } }
  });
  assert.equal(parsed.format, "sprite-sheet-json");
  assert.deepEqual(parsed.animations.idle.frames.map((frame) => frame.frame), ["0", "2", "0"]);
});

function trimmedAtlas(overrides = {}) {
  return {
    file: "hero_atlas.webp",
    fps: 12,
    frame_width: 12,
    frame_height: 10,
    atlas_width: 24,
    atlas_height: 12,
    frames: [
      { x: 0, y: 0, w: 6, h: 8, ox: 2, oy: 1 },
      { x: 6, y: 0, w: 10, h: 9, ox: 0, oy: 1 }
    ],
    states: {
      walk: { count: 3, sequence: [0, 1, 0] },
      pose: { count: 1, sequence: [1] }
    },
    ...overrides
  };
}

test("imports custom trimmed Atlas records and preserves logical size, offsets, shared FPS, and repeated state frames", () => {
  const parsed = parseAtlasImport({
    imageDimensions: { width: 24, height: 12 },
    metadata: trimmedAtlas()
  });
  assert.equal(parsed.format, "custom-trimmed-atlas-json");
  assert.deepEqual(parsed.frameConfig, {
    frameWidth: 12, frameHeight: 10, atlasWidth: 24, atlasHeight: 12, fps: 12, file: "hero_atlas.webp"
  });
  assert.deepEqual(
    [parsed.frames[0].x, parsed.frames[0].y, parsed.frames[0].width, parsed.frames[0].height,
      parsed.frames[0].offsetX, parsed.frames[0].offsetY, parsed.frames[0].logicalWidth, parsed.frames[0].logicalHeight],
    [0, 0, 6, 8, 2, 1, 12, 10]
  );
  assert.deepEqual(parsed.animations.walk.frames.map((frame) => frame.frame), ["0", "1", "0"]);
  assert.equal(parsed.animations.walk.fps, 12);
  assert.equal(parsed.animations.walk.loop, true);
  assert.equal(Object.hasOwn(parsed.animations.walk, "frameDurationsMs"), false);
});

test("custom trimmed Atlas accepts arbitrary canvas dimensions when every crop fits the actual image", () => {
  const parsed = parseAtlasImport({
    imageDimensions: { width: 12, height: 6 },
    metadata: trimmedAtlas()
  });
  assert.equal(parsed.format, "custom-trimmed-atlas-json");
  assert.deepEqual(parsed.dimensions, { width: 12, height: 6 });
  assert.equal(parsed.frameConfig.atlasWidth, 12);
  assert.equal(parsed.frameConfig.atlasHeight, 6);
  assert.equal(parsed.frameConfig.frameWidth, 6);
  assert.equal(parsed.frameConfig.frameHeight, 5);
  assert.ok(parsed.warnings.some((warning) => /Declared Atlas canvas 24×12 differs from the selected image 12×6/.test(warning)));
  assert.deepEqual(parsed.frames.map(({ x, y, width, height, offsetX, offsetY }) =>
    [x, y, width, height, offsetX, offsetY]), [
    [0, 0, 3, 4, 1, 0], [3, 0, 5, 5, 0, 0]
  ]);
});

test("custom trimmed Atlas rejects malformed structure, logical clipping, and invalid animation indices distinctly", () => {
  assert.throws(
    () => parseAtlasImport({ imageDimensions: { width: 24, height: 12 }, metadata: trimmedAtlas({ states: [] }) }),
    (error) => error.code === "INVALID_STRUCTURE" && /states must be a non-empty object/.test(error.message)
  );
  assert.throws(
    () => parseAtlasImport({
      imageDimensions: { width: 24, height: 12 },
      metadata: trimmedAtlas({ frames: [{ x: 0, y: 0, w: 11, h: 8, ox: 2, oy: 1 }] })
    }),
    (error) => error.code === "INVALID_FRAME_BOUNDARIES" && /logical frame box/.test(error.message)
  );
  assert.throws(
    () => parseAtlasImport({
      imageDimensions: { width: 24, height: 12 },
      metadata: trimmedAtlas({ states: { walk: { count: 2, sequence: [0, 9] } } })
    }),
    (error) => error.code === "INVALID_ANIMATION_SEQUENCE" && /invalid frame index 9/.test(error.message)
  );
  assert.throws(
    () => parseAtlasImport({
      imageDimensions: { width: 24, height: 12 },
      metadata: trimmedAtlas({ states: { walk: { count: 2, sequence: [0, 1, 0] } } })
    }),
    (error) => error.code === "INVALID_ANIMATION_SEQUENCE" && /count must match/.test(error.message)
  );
});

test("custom trimmed Atlas reports unknown source fields while preserving source bytes through its original path", () => {
  const parsed = parseAtlasImport({
    imageDimensions: { width: 24, height: 12 },
    metadata: trimmedAtlas({
      exporterNote: "kept in original source",
      frames: [
        { x: 0, y: 0, w: 6, h: 8, ox: 2, oy: 1, customFrameFlag: true },
        { x: 6, y: 0, w: 10, h: 9, ox: 0, oy: 1 }
      ],
      states: {
        walk: { count: 3, sequence: [0, 1, 0], customStateTag: "loop" },
        pose: { count: 1, sequence: [1] }
      }
    })
  });
  assert.match(parsed.warnings[0], /exporterNote/);
  assert.match(parsed.warnings[0], /frames\[0\]\.customFrameFlag/);
  assert.match(parsed.warnings[0], /states\.walk\.customStateTag/);
});

test("custom trimmed Atlas validates, retains, and warns about its optional combat block", () => {
  const parsed = parseAtlasImport({
    imageDimensions: { width: 24, height: 12 },
    sourceName: "hero_atlas.json",
    metadata: trimmedAtlas({
      combat: { facing: "left", walkSpeed: 40, range: 190, damage: 25, hitFrame: 1, customTuning: "kept" },
      states: {
        walk: { count: 3, sequence: [0, 1, 0] },
        attack: { count: 3, sequence: [1, 1, 0] }
      }
    })
  });
  assert.deepEqual(parsed.atlasCombat, {
    facing: "left", walkSpeed: 40, range: 190, damage: 25, hitFrame: 1,
    cooldownMs: 2400, hurtImmunityMs: 500, fps: 12, attackSequenceLength: 3,
    unsupportedFields: ["customTuning"]
  });
  assert.ok(parsed.warnings.some((warning) => warning.includes("combat.customTuning")));
});

test("custom trimmed Atlas reports combat validation errors with the source filename and field", () => {
  assert.throws(
    () => parseAtlasImport({
      imageDimensions: { width: 24, height: 12 },
      sourceName: "bad_atlas.json",
      metadata: trimmedAtlas({
        combat: { facing: "left", walkSpeed: 40, damage: 25, hitFrame: 3 },
        states: { attack: { count: 3, sequence: [0, 1, 1] } }
      })
    }),
    (error) => error.code === "INVALID_COMBAT_CONFIG" &&
      /bad_atlas\.json: combat\.range/.test(error.message)
  );
  assert.throws(
    () => parseAtlasImport({
      imageDimensions: { width: 24, height: 12 },
      sourceName: "bad_hit_atlas.json",
      metadata: trimmedAtlas({
        combat: { facing: "left", walkSpeed: 40, range: 190, damage: 25, hitFrame: 3 },
        states: { attack: { count: 3, sequence: [0, 1, 1] } }
      })
    }),
    (error) => error.code === "INVALID_COMBAT_CONFIG" &&
      /bad_hit_atlas\.json: combat\.hitFrame/.test(error.message)
  );
});

test("custom trimmed Atlas uses looping defaults for movement and one-shot defaults for actions", () => {
  const parsed = parseAtlasImport({
    imageDimensions: { width: 24, height: 12 },
    metadata: trimmedAtlas({
      states: {
        idle: { count: 2, sequence: [0, 1] },
        walk: { count: 3, sequence: [0, 1, 0] },
        attack: { count: 2, sequence: [1, 0] },
        hurt: { count: 2, sequence: [1, 0] },
        death: { count: 2, sequence: [1, 0] }
      }
    })
  });
  assert.equal(parsed.animations.idle.loop, true);
  assert.equal(parsed.animations.walk.loop, true);
  assert.equal(parsed.animations.attack.loop, false);
  assert.equal(parsed.animations.hurt.loop, false);
  assert.equal(parsed.animations.death.loop, false);
});

test("custom trimmed Atlas honors explicit per-state loop overrides", () => {
  const parsed = parseAtlasImport({
    imageDimensions: { width: 24, height: 12 },
    metadata: trimmedAtlas({
      states: {
        walk: { count: 2, sequence: [0, 1], loop: false },
        attack: { count: 2, sequence: [1, 0], loop: true }
      }
    })
  });
  assert.equal(parsed.animations.walk.loop, false);
  assert.equal(parsed.animations.attack.loop, true);
});


test("custom trimmed Atlas still rejects crop rectangles outside the actual image regardless of declared canvas size", () => {
  assert.throws(
    () => parseAtlasImport({
      imageDimensions: { width: 8, height: 8 },
      metadata: trimmedAtlas({
        atlas_width: 8,
        atlas_height: 8,
        frames: [{ x: 7, y: 1, w: 4, h: 4, ox: 0, oy: 1 }],
        states: { idle: { count: 1, sequence: [0] } }
      })
    }),
    (error) => error.code === "INVALID_FRAME_BOUNDARIES" &&
      /outside the actual image boundaries/.test(error.message) &&
      error.outOfBoundsFrames?.length === 1
  );
});

test("explicit animations metadata takes precedence over a duplicate frameTags fallback", () => {
  const metadata = texturePacker({
    walk_01: { frame: { x: 0, y: 0, w: 8, h: 8 } },
    walk_02: { frame: { x: 8, y: 0, w: 8, h: 8 } }
  }, {
    walk: { frames: ["walk_02", "walk_01"], fps: 14, loop: false }
  });
  metadata.meta.frameTags = [{ name: "walk", from: 0, to: 1, direction: "forward", loop: true }];
  const parsed = parseAtlasImport({ imageDimensions: dimensions, metadata });
  assert.deepEqual(parsed.animations.walk.frames.map((entry) => entry.frame), ["walk_02", "walk_01"]);
  assert.equal(parsed.animations.walk.fps, 14);
  assert.equal(parsed.animations.walk.loop, false);
});


test("rejects Sprite Sheet grids when both computed dimensions are negative", () => {
  assert.throws(
    () => parseAtlasImport({
      imageDimensions: { width: 16, height: 16 },
      metadata: { frameWidth: 32, frameHeight: 32, frameCount: 1 }
    }),
    /do not fit the actual image dimensions/
  );
});

test("rejects zero or negative custom trimmed frame extents before scaling", () => {
  for (const [field, value] of [["w", 0], ["w", -1], ["h", 0], ["h", -1]]) {
    const frame = { x: 0, y: 0, w: 6, h: 8, ox: 0, oy: 0, [field]: value };
    assert.throws(
      () => parseAtlasImport({ imageDimensions: { width: 24, height: 12 }, metadata: trimmedAtlas({ frames: [frame] }) }),
      (error) => error.code === "INVALID_FRAME_BOUNDARIES" && /width and height must be positive/.test(error.message)
    );
  }
});

test("does not misclassify unrelated JSON containing a generic file or fps field as custom trimmed Atlas", () => {
  assert.throws(
    () => parseAtlasImport({ imageDimensions: dimensions, metadata: { file: "metadata.json", fps: 12, frames: [] } }),
    (error) => error.code === "UNSUPPORTED_FORMAT"
  );
});
