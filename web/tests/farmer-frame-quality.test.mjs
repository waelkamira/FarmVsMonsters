import test from "node:test";
import assert from "node:assert/strict";
import { FARMER_FRAME_PADDING, getFarmerSheetReferenceHeight, resolveFarmerFrameOrigin, resolveFarmerSheetScale } from "../game/visuals/farmerFrameQuality.mjs";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const farmerFrameConfig = JSON.parse(readFileSync(
  resolve(here, "../game/visuals/farmer-frame-config.json"),
  "utf8"
));

test("farmer sheet reference uses the tallest visible pose, independent of frame order", () => {
  assert.equal(getFarmerSheetReferenceHeight([118, 142, 97, 135]), 142);
  assert.equal(getFarmerSheetReferenceHeight([97, 142, 118, 135]), 142);
});

test("farmer animation sheets resolve a stable scale from their tallest pose", () => {
  assert.equal(resolveFarmerSheetScale(180, [120, 150, 135]), 1.2);
  assert.equal(resolveFarmerSheetScale(180, [150, 120, 135]), 1.2);
});

test("invalid or empty frame measurements safely return null", () => {
  assert.equal(getFarmerSheetReferenceHeight([0, -2, Number.NaN, Infinity]), null);
  assert.equal(resolveFarmerSheetScale(180, []), null);
  assert.equal(resolveFarmerSheetScale(0, [100]), null);
});

test("battle scene premeasures all farmer poses before caching a sheet scale", () => {
  const battle = readFileSync(resolve(here, "../game/scenes/BattleScene.js"), "utf8");
  assert.match(battle, /Object\.entries\(texture\.frames \|\| \{\}\)/);
  assert.match(battle, /getFarmerSheetReferenceHeight\(frameHeights\)/);
  assert.match(battle, /resolveFarmerSheetScale\(this\.farmerTargetDisplayHeight, \[referenceHeight\]\)/);
  assert.match(battle, /farmerTextureReferenceHeights/);
  assert.match(battle, /resolveFarmerFrameOrigin\(bounds, frame, \{/);
  assert.match(battle, /preserveVerticalOffset: textureKey === "farmer-jump"/);
  assert.doesNotMatch(battle, /sprite\.setOrigin\(\s*\(bounds\.minX/);
});


test("farmer uses the same perspective-aware cell occupancy target as plants and monsters", () => {
  const battle = readFileSync(resolve(here, "../game/scenes/BattleScene.js"), "utf8");
  assert.match(battle, /this\.farmerTargetDisplayHeight = REFERENCE_CELL_SIZE \* CHARACTER_CELL_OCCUPANCY \* getLanePerspectiveScale\(this\.laneYs, 2\)/);
  assert.match(battle, /resolveFarmerSheetScale\(this\.farmerTargetDisplayHeight, \[referenceHeight\]\)/);
  assert.match(battle, /resolveFarmerSheetScale\(this\.farmerTargetDisplayHeight, \[frame\.height\]\)/);
  assert.doesNotMatch(battle, /this\.farmerTargetDisplayHeight = referenceHeight \* 0\.63/);
});


test("jump frame origins preserve vertical offsets against one fixed ground anchor", () => {
  const jumpConfig = farmerFrameConfig.actions.jump;
  const frame = { width: jumpConfig.frameWidth, height: jumpConfig.frameHeight };
  const lowerPose = resolveFarmerFrameOrigin(
    { minX: 30, maxX: 250, maxY: frame.height - 20 },
    frame,
    { preserveVerticalOffset: true }
  );
  const airbornePose = resolveFarmerFrameOrigin(
    { minX: 30, maxX: 250, maxY: frame.height - 160 },
    frame,
    { preserveVerticalOffset: true }
  );
  assert.equal(FARMER_FRAME_PADDING, farmerFrameConfig.padding);
  assert.equal(lowerPose.y, (frame.height - FARMER_FRAME_PADDING) / frame.height);
  assert.equal(airbornePose.y, lowerPose.y);
  assert.notEqual(
    resolveFarmerFrameOrigin({ minX: 30, maxX: 250, maxY: frame.height - 20 }, frame).y,
    resolveFarmerFrameOrigin({ minX: 30, maxX: 250, maxY: frame.height - 160 }, frame).y
  );
});

test("non-jump farmer frames anchor their origin to the visible foot baseline", () => {
  const hitConfig = farmerFrameConfig.actions.hit;
  const origin = resolveFarmerFrameOrigin(
    { minX: 20, maxX: 270, maxY: hitConfig.frameHeight - 17 },
    { width: hitConfig.frameWidth, height: hitConfig.frameHeight }
  );
  assert.equal(origin.y, (hitConfig.frameHeight - 16) / hitConfig.frameHeight);
});
