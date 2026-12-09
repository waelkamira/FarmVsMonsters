import test from "node:test";
import assert from "node:assert/strict";
import { atlasValidationFailure, groupAtlasFolderFiles, isAtlasReimportConflict, uploadAtlasFiles } from "../app/fx-studio/atlasImportClient.mjs";

function folderFile(relativePath) {
  const filename = relativePath.split("/").pop();
  return { name: filename, webkitRelativePath: "Characters/" + relativePath };
}

test("folder pairing uses exact base names, relative directories, and optional animation files", () => {
  const candidates = groupAtlasFolderFiles([
    folderFile("Knight/atlas.webp"),
    folderFile("Knight/atlas.json"),
    folderFile("Knight/atlas.animations.json"),
    folderFile("Mage/atlas.webp"),
    folderFile("Mage/metadata.json")
  ]);
  const knight = candidates.find((candidate) => candidate.name === "atlas" && candidate.id === "knight-atlas");
  assert.ok(knight);
  assert.equal(knight.image.name, "atlas.webp");
  assert.equal(knight.metadata.name, "atlas.json");
  assert.equal(knight.animations.name, "atlas.animations.json");
  assert.deepEqual(knight.errors, []);

  const mageImage = candidates.find((candidate) => candidate.image?.webkitRelativePath.includes("Mage/atlas.webp"));
  const mageMetadata = candidates.find((candidate) => candidate.metadata?.webkitRelativePath.includes("Mage/metadata.json"));
  assert.equal(mageImage.metadata, null);
  assert.match(mageImage.validation.message, /JSON/);
  assert.equal(mageMetadata.image, null);
  assert.match(mageMetadata.validation.message, /صورة/);
});

test("folder pairing accepts the common parenthesized duplicate-download suffix without merging ambiguous pairs", () => {
  const candidates = groupAtlasFolderFiles([
    folderFile("M004_atlas.webp"),
    folderFile("M004_atlas(1).json"),
    folderFile("Ambiguous/atlas.png"),
    folderFile("Ambiguous/atlas(1).png"),
    folderFile("Ambiguous/atlas.json")
  ]);
  const m004 = candidates.find((candidate) => candidate.key === "m004_atlas");
  assert.equal(m004.image.name, "M004_atlas.webp");
  assert.equal(m004.metadata.name, "M004_atlas(1).json");
  assert.deepEqual(m004.errors, []);
  const ambiguous = candidates.find((candidate) => candidate.key === "ambiguous/atlas");
  assert.match(ambiguous.validation.message, /عدة صور/);
});

test("folder pairing reports duplicate files and unsupported image pairs independently", () => {
  const candidates = groupAtlasFolderFiles([
    folderFile("One/sprite.png"),
    folderFile("One/sprite.webp"),
    folderFile("One/sprite.json"),
    folderFile("Two/portrait.jpg"),
    folderFile("Two/portrait.json")
  ]);
  const duplicate = candidates.find((candidate) => candidate.key === "one/sprite");
  const unsupported = candidates.find((candidate) => candidate.key === "two/portrait");
  assert.match(duplicate.validation.message, /عدة صور/);
  assert.match(unsupported.validation.message, /ليست PNG أو WebP/);
});

test("atlas validation surfaces specific error categories and dimension details", () => {
  const validation = atlasValidationFailure(Object.assign(new TypeError("atlas dimension mismatch"), {
    code: "DIMENSION_MISMATCH",
    declaredDimensions: { width: 1022, height: 2556 },
    actualDimensions: { width: 818, height: 2048 },
    outOfBoundsFrames: [{ index: 1 }],
    frameCount: 92,
    stateCount: 4,
    states: [
      { name: "walk", sequenceLength: 18 },
      { name: "attack", sequenceLength: 36 },
      { name: "hurt", sequenceLength: 12 },
      { name: "death", sequenceLength: 30 }
    ],
    fps: 12
  }));
  assert.equal(validation.category, "أبعاد Atlas غير متطابقة");
  assert.deepEqual(validation.declaredDimensions, { width: 1022, height: 2556 });
  assert.deepEqual(validation.actualDimensions, { width: 818, height: 2048 });
  assert.equal(validation.outOfBoundsFrames.length, 1);
  assert.equal(validation.frameCount, 92);
  assert.equal(validation.stateCount, 4);
  assert.deepEqual(validation.states.map((state) => state.sequenceLength), [18, 36, 12, 30]);
});

test("re-import conflict responses retain choices and post the explicit keep or apply decision", async () => {
  const previousFetch = globalThis.fetch;
  const previousFormData = globalThis.FormData;
  class MockFormData {
    values = new Map();
    set(key, value) { this.values.set(key, value); }
    get(key) { return this.values.get(key); }
  }
  globalThis.FormData = MockFormData;
  const submitted = [];
  globalThis.fetch = async (_url, options) => {
    submitted.push(options.body.get("atlasEditResolution"));
    return {
      ok: false,
      status: 409,
      json: async () => ({
        error: "تتطلب إعادة استيراد Atlas قراراً.",
        code: "ATLAS_MANUAL_EDITS_CONFIRMATION_REQUIRED",
        conflicts: [{ field: "atlasCombat", reason: "user-edited" }],
        choices: [{ value: "keep" }, { value: "apply" }]
      })
    };
  };
  const candidate = {
    type: "monster", id: "hero", name: "Hero",
    image: { name: "hero.webp" }, metadata: { name: "hero.json" }, animations: null
  };

  try {
    for (const decision of ["keep", "apply"]) {
      await assert.rejects(uploadAtlasFiles(candidate, true, decision), (error) => {
        assert.equal(error.code, "ATLAS_MANUAL_EDITS_CONFIRMATION_REQUIRED");
        assert.deepEqual(error.conflicts, [{ field: "atlasCombat", reason: "user-edited" }]);
        assert.deepEqual(error.choices, [{ value: "keep" }, { value: "apply" }]);
        assert.equal(isAtlasReimportConflict(error), true);
        return true;
      });
    }
    assert.deepEqual(submitted, ["keep", "apply"]);
  } finally {
    globalThis.fetch = previousFetch;
    globalThis.FormData = previousFormData;
  }
});

test("ordinary Atlas upload failures remain visible and are not treated as edit conflicts", async () => {
  const previousFetch = globalThis.fetch;
  const previousFormData = globalThis.FormData;
  class MockFormData {
    set() {}
  }
  globalThis.FormData = MockFormData;
  globalThis.fetch = async () => ({
    ok: false,
    status: 500,
    json: async () => ({ error: "تعذر حفظ الأصل.", code: "STUDIO_SAVE_FAILED" })
  });
  try {
    await assert.rejects(
      uploadAtlasFiles({
        type: "monster", id: "hero", name: "Hero",
        image: {}, metadata: {}, animations: null
      }),
      (error) => {
        assert.equal(error.message, "تعذر حفظ الأصل.");
        assert.equal(isAtlasReimportConflict(error), false);
        return true;
      }
    );
  } finally {
    globalThis.fetch = previousFetch;
    globalThis.FormData = previousFormData;
  }
});
