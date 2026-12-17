import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateSeedCardIconLayout,
  SEED_CARD_ICON_FILL,
  SEED_CARD_HEIGHT,
  SEED_CARD_WIDTH
} from "../game/scenes/SeedCardIconLayout.mjs";

test("seed icon centers visible pixels instead of the full off-center frame", () => {
  const layout = calculateSeedCardIconLayout(
    { width: 200, height: 100, sourceSizeW: 200, sourceSizeH: 100, trimmed: false },
    { minX: 60, minY: 10, maxX: 159, maxY: 59, width: 100, height: 50 }
  );
  assert.equal(layout.originX, 0.55);
  assert.equal(layout.originY, 0.35);
});

test("seed icon origin includes TexturePacker trim offsets", () => {
  const layout = calculateSeedCardIconLayout(
    {
      width: 100, height: 50, realWidth: 300, realHeight: 200,
      sourceSizeW: 300, sourceSizeH: 200, trimmed: true,
      spriteSourceSizeX: 100, spriteSourceSizeY: 40
    },
    { minX: 0, minY: 0, maxX: 99, maxY: 49, width: 100, height: 50 }
  );
  assert.equal(layout.originX, 0.5);
  assert.equal(layout.originY, 0.325);
});

test("seed icon zoom fills up to 97% of the full card without stretching", () => {
  const bounds = { minX: 0, minY: 0, maxX: 199, maxY: 99, width: 200, height: 100 };
  const layout = calculateSeedCardIconLayout(
    { width: 200, height: 100, sourceSizeW: 200, sourceSizeH: 100 },
    bounds
  );
  assert.equal(SEED_CARD_ICON_FILL, 0.97);
  assert.equal(layout.scale, (SEED_CARD_WIDTH * 0.97) / 200);
  assert.equal(layout.visibleWidth * layout.scale, SEED_CARD_WIDTH * 0.97);
  assert.equal(layout.visibleHeight * layout.scale, 100 * layout.scale);
  assert.ok(layout.visibleHeight * layout.scale <= SEED_CARD_HEIGHT * 0.97);
});


test("tall seed plants use the same uniform zoom rule and preserve their proportions", () => {
  const layout = calculateSeedCardIconLayout(
    { width: 100, height: 200, sourceSizeW: 100, sourceSizeH: 200 },
    { minX: 0, minY: 0, maxX: 99, maxY: 199, width: 100, height: 200 }
  );
  assert.equal(layout.scale, (SEED_CARD_HEIGHT * 0.97) / 200);
  assert.equal(layout.visibleHeight * layout.scale, SEED_CARD_HEIGHT * 0.97);
  assert.equal(layout.visibleWidth * layout.scale, 100 * layout.scale);
  assert.ok(layout.visibleWidth * layout.scale <= SEED_CARD_WIDTH * 0.97);
});
