import test from "node:test";
import assert from "node:assert/strict";
import { planDeletion } from "../game/studio/assetDeletion.mjs";

test("ownerAssetId alone includes every owned Atlas audio record in deletion closure", () => {
  const character = {
    id: "m004", type: "monster", name: "m004 (10) atlas",
    path: "/assets/monsters/m004.png",
    atlasAudioAssets: { attack: ["only-one-indexed-audio"] }
  };
  const owned = Array.from({ length: 8 }, (_, index) => ({
    id: `m004-${index + 1}-audio`,
    type: "audio",
    name: `m004 audio ${index + 1}`,
    ownerAssetId: "m004",
    status: index % 2 ? "archived" : "draft",
    path: `/assets/audio/m004-${index + 1}.ogg`
  }));
  const assets = [character, ...owned];
  const registry = { assets };
  const plan = planDeletion("m004", {
    assets,
    stageConfig: { stages: {} },
    sourceFiles: [],
    dataSources: { "game/data/studioAssetRegistry.json": registry }
  });

  for (const child of owned) {
    assert.ok(plan.entityIdsInDeletionClosure.includes(child.id), child.id);
    assert.ok(plan.filesToDelete.includes(child.path), child.path);
  }
  assert.equal(plan.blockingDataReferences.length, 0);
  assert.equal(plan.canDelete, true);
});

test("owned audio file remains protected when another retained asset uses the same path", () => {
  const character = { id: "m004", type: "monster", path: "/assets/monsters/m004.png" };
  const audio = {
    id: "m004-attack-audio", type: "audio", ownerAssetId: "m004",
    path: "/assets/audio/shared-attack.ogg"
  };
  const otherCharacter = {
    id: "m005", type: "monster", path: "/assets/monsters/m005.png",
    sounds: [{ id: audio.id, path: audio.path, ownership: "shared" }]
  };
  const plan = planDeletion("m004", {
    assets: [character, audio, otherCharacter],
    stageConfig: { stages: {} },
    sourceFiles: [],
    dataSources: {}
  });

  assert.ok(plan.entityIdsInDeletionClosure.includes(audio.id));
  assert.ok(!plan.filesToDelete.includes(audio.path));
  assert.ok(plan.sharedFilesToKeep.some((file) => file.path === audio.path));
});
