import test from "node:test";
import assert from "node:assert/strict";
import { atlasValidationCategory, atlasValidationFailure, expandAtlasZip, groupAtlasFolderFiles, isAtlasExistingAssetConfirmationRequired, isAtlasReimportConflict, uploadAtlasFiles } from "../app/fx-studio/atlasImportClient.mjs";
import { getAtlasAudioValidationErrors } from "../game/studio/atlasAudioCues.mjs";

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

test("stale folder asset lists preserve server asset details for explicit re-import confirmation", async () => {
  const previousFetch = globalThis.fetch;
  const previousFormData = globalThis.FormData;
  class MockFormData { set() {} }
  globalThis.FormData = MockFormData;
  globalThis.fetch = async () => ({
    ok: false,
    status: 409,
    json: async () => ({
      error: "المعرّف موجود بالفعل.",
      code: "ATLAS_REIMPORT_CONFIRMATION_REQUIRED",
      asset: { id: "m004", type: "monster", revision: 3 }
    })
  });
  try {
    await assert.rejects(uploadAtlasFiles({
      type: "monster", id: "m004", name: "M004", image: {}, metadata: {}
    }), (error) => {
      assert.equal(error.status, 409);
      assert.deepEqual(error.asset, { id: "m004", type: "monster", revision: 3 });
      assert.equal(isAtlasExistingAssetConfirmationRequired(error), true);
      return true;
    });
  } finally {
    globalThis.fetch = previousFetch;
    globalThis.FormData = previousFormData;
  }
});

test("browser MessageEvent failures are converted to safe Atlas validation text", () => {
  const event = new MessageEvent("message", { data: { reason: "worker failed" } });
  const validation = atlasValidationFailure(event);
  assert.equal(validation.valid, false);
  assert.equal(typeof validation.message, "string");
  assert.equal(validation.message, "تعذر التحقق من ملفات Atlas.");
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
    submitted.push({ decision: options.body.get("atlasEditResolution"), gameScalePercent: options.body.get("gameScalePercent") });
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
    type: "monster", id: "hero", name: "Hero", gameScalePercent: 145, gameScaleEdited: true,
    image: { name: "hero.webp" }, metadata: { name: "hero.json" }, animations: null
  };

  try {
    for (const decision of ["keep", "apply"]) {
      await assert.rejects(uploadAtlasFiles(candidate, decision), (error) => {
        assert.equal(error.code, "ATLAS_MANUAL_EDITS_CONFIRMATION_REQUIRED");
        assert.deepEqual(error.conflicts, [{ field: "atlasCombat", reason: "user-edited" }]);
        assert.deepEqual(error.choices, [{ value: "keep" }, { value: "apply" }]);
        assert.equal(isAtlasReimportConflict(error), true);
        return true;
      });
    }
    assert.deepEqual(submitted, [
      { decision: "keep", gameScalePercent: "145" },
      { decision: "apply", gameScalePercent: "145" }
    ]);
  } finally {
    globalThis.fetch = previousFetch;
    globalThis.FormData = previousFormData;
  }
});

test("reviewed animation-card drafts are sent with the original Atlas files for server validation", async () => {
  const previousFetch = globalThis.fetch;
  const previousFormData = globalThis.FormData;
  class MockFormData {
    values = new Map();
    set(key, value) { this.values.set(key, value); }
    get(key) { return this.values.get(key); }
  }
  globalThis.FormData = MockFormData;
  let submitted;
  globalThis.fetch = async (_url, options) => {
    submitted = options.body;
    return { ok: true, json: async () => ({ asset: { id: "hero" } }) };
  };
  const draft = { walk: { frames: [{ frame: "walk_01" }, { frame: "walk_02" }], fps: 12, loop: true } };
  try {
    await uploadAtlasFiles({
      type: "monster", id: "hero", name: "Hero",
      image: { name: "hero.webp" }, metadata: { name: "hero.json" }, animations: null,
      parsedAnimations: draft, animationDraftEdited: true
    });
    assert.deepEqual(JSON.parse(submitted.get("atlasAnimationDraft")), draft);
    assert.equal(submitted.get("id"), undefined);
    assert.equal(submitted.get("type"), "monster");
    assert.equal(submitted.get("name"), "Hero");
  } finally {
    globalThis.fetch = previousFetch;
    globalThis.FormData = previousFormData;
  }
});

test("Atlas reimport serializes the saved projectile attachment instead of replacing it with defaults", async () => {
  const previousFetch = globalThis.fetch;
  const previousFormData = globalThis.FormData;
  class MockFormData {
    values = new Map();
    set(key, value) { this.values.set(key, value); }
    get(key) { return this.values.get(key); }
  }
  globalThis.FormData = MockFormData;
  let submitted;
  globalThis.fetch = async (_url, options) => {
    submitted = options.body;
    return { ok: true, json: async () => ({ success: true, asset: { id: "m004" } }) };
  };
  const attachment = {
    assetId: "proj-saved",
    anchor: { x: 0.73, y: 0.38 },
    scale: 1.65,
    flipX: true,
    frameCount: 6,
    rows: 2,
    columns: 3
  };
  const fxProfile = { version: 1, profile: { projectileAttachment: attachment, projectile: { speed: 0.7 } } };
  try {
    await uploadAtlasFiles({
      type: "monster", id: "m004", name: "M004",
      image: { name: "m004.webp" }, metadata: { name: "m004.json" },
      projectileAssetId: "proj-saved",
      fxProfile,
      projectileCombat: { projectileSpeed: 390, projectileCollisionRadius: 31 },
      effects: ["impact-spark"]
    });
    assert.deepEqual(JSON.parse(submitted.get("projectileAttachment")), attachment);
    assert.deepEqual(JSON.parse(submitted.get("projectileLoadout")), {
      fxProfile,
      combat: { projectileSpeed: 390, projectileCollisionRadius: 31 },
      effects: ["impact-spark"]
    });
    assert.equal(submitted.get("projectileAssetId"), "proj-saved");
  } finally {
    globalThis.fetch = previousFetch;
    globalThis.FormData = previousFormData;
  }
});

test("Atlas import serializes edited legacy combat metadata instead of dropping it", async () => {
  const previousFetch = globalThis.fetch;
  const previousFormData = globalThis.FormData;
  class MockFormData {
    values = new Map();
    set(key, value) { this.values.set(key, value); }
    get(key) { return this.values.get(key); }
  }
  globalThis.FormData = MockFormData;
  let submitted;
  globalThis.fetch = async (_url, options) => {
    submitted = options.body;
    return { ok: true, json: async () => ({ asset: { id: "m004" } }) };
  };
  const atlasCombat = {
    facing: "left", walkSpeed: 91, range: 275, damage: 38,
    hitFrame: 4, cooldownMs: 1350, hurtImmunityMs: 620
  };
  try {
    await uploadAtlasFiles({
      type: "monster", id: "m004", name: "M004",
      image: { name: "m004.webp" }, metadata: { name: "m004.json" },
      validation: { parsed: { atlasCombat } }, atlasCombatEdited: true
    });
    assert.deepEqual(JSON.parse(submitted.get("atlasCombatDraft")), atlasCombat);
  } finally {
    globalThis.fetch = previousFetch;
    globalThis.FormData = previousFormData;
  }
});

test("Atlas upload classifies a 401 as an expired Studio session without losing the response status", async () => {
  const previousFetch = globalThis.fetch;
  const previousFormData = globalThis.FormData;
  class MockFormData { set() {} }
  globalThis.FormData = MockFormData;
  globalThis.fetch = async () => ({
    ok: false,
    status: 401,
    json: async () => ({ error: "Unauthorized." })
  });
  try {
    await assert.rejects(
      uploadAtlasFiles({
        type: "monster", id: "hero", name: "Hero",
        image: {}, metadata: {}, animations: null
      }),
      (error) => {
        assert.equal(error.status, 401);
        assert.equal(error.code, "STUDIO_SESSION_EXPIRED");
        assert.match(error.message, /انتهت جلسة Studio/);
        return true;
      }
    );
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


test("folder pairing reads movement suffixes from audio files placed directly in audio/", () => {
  const withAudio = (relativePath, type, size = 32) => ({
    ...folderFile(relativePath), type, size
  });
  const candidates = groupAtlasFolderFiles([
    withAudio("M004 (2)/M004 (2)_atlas.webp", "image/webp"),
    withAudio("M004 (2)/M004 (2)_atlas.json", "application/json"),
    withAudio("M004 (2)/audio/M004 (2)_walk.ogg", "audio/ogg"),
    withAudio("M004 (2)/audio/M004 (2)_attack.ogg", "audio/ogg"),
    withAudio("M004 (2)/audio/M004 (2)_hurt.ogg", "audio/ogg"),
    withAudio("M004 (2)/audio/M004 (2)_death.ogg", "audio/ogg")
  ]);
  assert.equal(candidates.length, 1);
  assert.deepEqual(candidates[0].audioFiles.map((entry) => entry.state), ["attack", "death", "hurt", "walk"]);
  assert.deepEqual(candidates[0].errors, []);
});

test("folder import does not duplicate a character folder prefix in the generated asset ID", () => {
  const withAudio = (relativePath, type, size = 32) => ({
    ...folderFile(relativePath), type, size
  });
  const candidate = groupAtlasFolderFiles([
    withAudio("M004 (9)/M004 (9)_atlas.webp", "image/webp"),
    withAudio("M004 (9)/M004 (9)_atlas.json", "application/json"),
    withAudio("M004 (9)/audio/M004 (9)_walk.ogg", "audio/ogg")
  ])[0];
  assert.equal(candidate.id, "m004-9-atlas");
  assert.deepEqual(candidate.audioFiles.map((entry) => entry.state), ["walk"]);
  assert.deepEqual(candidate.errors, []);
});

test("folder pairing attaches every supported audio format by movement state to the matching character directory", () => {
  const withAudio = (relativePath, type, size = 32) => ({
    ...folderFile(relativePath), type, size
  });
  const candidates = groupAtlasFolderFiles([
    withAudio("M004/atlas.png", "image/png"),
    withAudio("M004/atlas.json", "application/json"),
    withAudio("M004/audio/walk/steps.ogg", "audio/ogg"),
    withAudio("M004/audio/attack/bite.mp3", "audio/mpeg"),
    withAudio("M004/audio/hurt/hit.wav", "audio/wav"),
    withAudio("M004/audio/death/fall.m4a", "audio/mp4")
  ]);
  assert.equal(candidates.length, 1);
  assert.deepEqual(candidates[0].audioFiles.map((entry) => entry.state), ["attack", "death", "hurt", "walk"]);
  assert.deepEqual(candidates[0].errors, []);
});

test("folder pairing accepts MP3 audio without warning or blocking valid Atlas imports", () => {
  const withAudio = (relativePath, type, size = 32) => ({
    ...folderFile(relativePath), type, size
  });
  const candidate = groupAtlasFolderFiles([
    withAudio("M004/atlas.webp", "image/webp"),
    withAudio("M004/atlas.json", "application/json"),
    withAudio("M004/audio/walk/steps.ogg", "audio/ogg"),
    withAudio("M004/audio/attack/bite.mp3", "audio/mpeg")
  ])[0];
  assert.deepEqual(candidate.audioFiles.map((entry) => entry.state), ["attack", "walk"]);
  assert.deepEqual(candidate.errors, []);
  assert.ok(!candidate.warnings.some((warning) => warning.includes("bite.mp3")));
});

test("folder pairing recognizes monster runtime event folders and filename suffixes", () => {
  const withAudio = (relativePath, type, size = 32) => ({
    ...folderFile(relativePath), type, size
  });
  const candidate = groupAtlasFolderFiles([
    withAudio("M004/atlas.png", "image/png"),
    withAudio("M004/atlas.json", "application/json"),
    withAudio("M004/audio/projectile-impact/impact.ogg", "audio/ogg"),
    withAudio("M004/audio/status-electric-shock/electric.ogg", "audio/ogg"),
    withAudio("M004/audio/M004_hurt-heavy.wav", "audio/wav")
  ])[0];
  assert.deepEqual(candidate.audioFiles.map((entry) => entry.state), [
    "hurt-heavy", "projectile-impact", "status-electric-shock"
  ]);
  assert.deepEqual(candidate.errors, []);
});

test("folder pairing rejects unsupported or misplaced audio and excessive variations", () => {
  const withAudio = (relativePath, type = "audio/ogg", size = 32) => ({
    ...folderFile(relativePath), type, size
  });
  const candidate = groupAtlasFolderFiles([
    withAudio("M004/atlas.png", "image/png"),
    withAudio("M004/atlas.json", "application/json"),
    withAudio("M004/audio/walk/a.ogg"),
    withAudio("M004/audio/walk/b.ogg"),
    withAudio("M004/audio/walk/c.ogg"),
    withAudio("M004/audio/walk/d.ogg"),
    withAudio("M004/audio/walk/e.ogg"),
    withAudio("M004/audio/walk/f.ogg"),
    withAudio("M004/audio/walk/g.ogg"),
    withAudio("M004/audio/dance/dance.ogg"),
    withAudio("M004/audio/walk/unsupported.flac", "audio/flac")
  ])[0];
  assert.equal(candidate.audioFiles.length, 7);
  assert.deepEqual(candidate.audioFiles.map((entry) => entry.state), ["walk", "walk", "walk", "walk", "walk", "walk", "walk"]);
  assert.ok(!candidate.errors.some((message) => message.includes("الحد الأقصى")));
  assert.ok(candidate.errors.some((message) => message.includes("غير مدعوم")));
  assert.ok(!candidate.errors.some((message) => message.includes("unsupported.flac")));
});

test("ZIP expansion rejects malformed archives before extracting content", async () => {
  const { expandAtlasZip } = await import("../app/fx-studio/atlasImportClient.mjs");
  await assert.rejects(expandAtlasZip({
    size: 22,
    arrayBuffer: async () => new Uint8Array(22).buffer
  }), /ZIP/);
});

test("Atlas audio validation accepts MP3, WAV, OGG, and M4A consistently", () => {
  for (const [name, type] of [["walk.mp3", "audio/mpeg"], ["walk.wav", "audio/wav"], ["walk.ogg", "audio/ogg"], ["walk.m4a", "audio/mp4"]]) {
    const errors = getAtlasAudioValidationErrors("monster", [{
      state: "walk", file: { name, type, size: 12 }
    }]);
    assert.deepEqual(errors, [], name + " should be accepted by the shared Studio audio rules");
  }
});

test("Atlas upload includes movement audio and its state mapping", async () => {
  const previousFetch = globalThis.fetch;
  const previousFormData = globalThis.FormData;
  class MockFormData {
    values = new Map();
    appended = [];
    set(key, value) { this.values.set(key, value); }
    append(key, value, filename) { this.appended.push({ key, value, filename }); }
  }
  globalThis.FormData = MockFormData;
  let submitted;
  globalThis.fetch = async (_url, options) => {
    submitted = options.body;
    return { ok: true, json: async () => ({ success: true, asset: { id: "m004" } }) };
  };
  const audioFile = { name: "steps.ogg", type: "audio/ogg", size: 32 };
  try {
    for (const type of ["monster", "plant"]) {
      submitted = null;
      await uploadAtlasFiles({
        type, id: "m004", name: "M004",
        image: { name: "m004.png" }, metadata: { name: "m004.json" },
        audioFiles: [{ state: "walk", frameIndex: 0, atMs: 0, loop: true, file: audioFile }]
      });
      assert.deepEqual(submitted.values.get("atlasAudioStates"), JSON.stringify(["walk"]));
      assert.deepEqual(JSON.parse(submitted.values.get("atlasAudioCues")), [{
        state: "walk", frameIndex: 0, atMs: 0, loop: true, volume: 1, rate: 1,
        weight: 1, probability: 1, priority: 5, cooldownMs: 0, durationMs: null, group: "atlas-walk-0"
      }]);
      assert.equal(submitted.appended.length, 1);
      assert.equal(submitted.appended[0].key, "atlasAudio");
      assert.equal(submitted.appended[0].value, audioFile);
    }
  } finally {
    globalThis.fetch = previousFetch;
    globalThis.FormData = previousFormData;
  }
});


function makeStoredZip(filename, payload) {
  const name = Buffer.from(filename);
  const data = Buffer.from(payload);
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  crc = (crc ^ 0xffffffff) >>> 0;
  const local = Buffer.alloc(30 + name.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0, 6);
  local.writeUInt16LE(0, 8);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(name.length, 26);
  name.copy(local, 30);
  const central = Buffer.alloc(46 + name.length);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0, 8);
  central.writeUInt16LE(0, 10);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(name.length, 28);
  central.writeUInt32LE(0, 42);
  name.copy(central, 46);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(local.length + data.length, 16);
  return Buffer.concat([local, name.length ? data : data, central, end]);
}

test("ZIP expansion extracts a stored file with a safe relative path and verifies CRC", async () => {
  const OriginalFile = globalThis.File;
  class MockFile extends Blob {
    constructor(parts, name, options) { super(parts, options); this.name = name; }
  }
  globalThis.File = MockFile;
  try {
    const archive = makeStoredZip("M004/audio/walk/steps.ogg", Buffer.from("OggS-test"));
    const extracted = await expandAtlasZip({
      size: archive.length,
      arrayBuffer: async () => archive.buffer.slice(archive.byteOffset, archive.byteOffset + archive.byteLength)
    });
    assert.equal(extracted.length, 1);
    assert.equal(extracted[0].name, "steps.ogg");
    assert.equal(extracted[0].webkitRelativePath, "ZIP/M004/audio/walk/steps.ogg");
    assert.equal(extracted[0].type, "audio/ogg");
    assert.equal(await extracted[0].text(), "OggS-test");
  } finally {
    if (OriginalFile === undefined) delete globalThis.File;
    else globalThis.File = OriginalFile;
  }
});



function makeStoredZipBundle(entries) {
  const localRecords = [];
  const centralRecords = [];
  let localOffset = 0;
  for (const { filename, payload } of entries) {
    const name = Buffer.from(filename);
    const data = Buffer.from(payload);
    let crc = 0xffffffff;
    for (const byte of data) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    crc = (crc ^ 0xffffffff) >>> 0;

    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    name.copy(local, 30);
    const localRecord = Buffer.concat([local, data]);
    localRecords.push(localRecord);

    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(localOffset, 42);
    name.copy(central, 46);
    centralRecords.push(central);
    localOffset += localRecord.length;
  }

  const centralDirectory = Buffer.concat(centralRecords);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(localOffset, 16);
  return Buffer.concat([...localRecords, centralDirectory, end]);
}

test("ZIP import groups a complete Atlas character with its movement audio", async () => {
  const OriginalFile = globalThis.File;
  class MockFile extends Blob {
    constructor(parts, name, options) { super(parts, options); this.name = name; }
  }
  globalThis.File = MockFile;
  try {
    const archive = makeStoredZipBundle([
      { filename: "M004 (9)/M004 (9)_atlas.webp", payload: Buffer.from("RIFF-webp-image") },
      { filename: "M004 (9)/M004 (9)_atlas.json", payload: Buffer.from('{"frames":{},"meta":{}}') },
      { filename: "M004 (9)/audio/walk/steps.ogg", payload: Buffer.from("OggS-walk") },
      { filename: "M004 (9)/audio/attack/bite.ogg", payload: Buffer.from("OggS-attack") }
    ]);
    const files = await expandAtlasZip({
      size: archive.length,
      arrayBuffer: async () => archive.buffer.slice(archive.byteOffset, archive.byteOffset + archive.byteLength)
    });
    const candidates = groupAtlasFolderFiles(files);

    assert.equal(candidates.length, 1);
    assert.equal(candidates[0].id, "m004-9-atlas");
    assert.equal(candidates[0].image.name, "M004 (9)_atlas.webp");
    assert.equal(candidates[0].metadata.name, "M004 (9)_atlas.json");
    assert.deepEqual(candidates[0].audioFiles.map((entry) => entry.state), ["attack", "walk"]);
    assert.deepEqual(candidates[0].errors, []);
  } finally {
    if (OriginalFile === undefined) delete globalThis.File;
    else globalThis.File = OriginalFile;
  }
});

test("ZIP expansion rejects path traversal before extracting files", async () => {
  const archive = makeStoredZip("../outside.png", Buffer.from("unsafe"));
  await assert.rejects(expandAtlasZip({
    size: archive.length,
    arrayBuffer: async () => archive.buffer.slice(archive.byteOffset, archive.byteOffset + archive.byteLength)
  }), /غير آمن/);
});


test("audio-only folders remain visible as invalid candidates instead of being silently ignored", () => {
  const orphan = groupAtlasFolderFiles([
    { ...folderFile("M004/audio/walk/steps.ogg"), type: "audio/ogg", size: 12 }
  ]);
  assert.equal(orphan.length, 1);
  assert.equal(orphan[0].audioFiles.length, 1);
  assert.equal(orphan[0].image, null);
  assert.ok(orphan[0].errors.some((message) => message.includes("صورة")));
});

test("audio is rejected when multiple Atlas characters share the same parent folder", () => {
  const make = (relativePath, type, size = 10) => ({ ...folderFile(relativePath), type, size });
  const candidates = groupAtlasFolderFiles([
    make("M004/one.png", "image/png"), make("M004/one.json", "application/json"),
    make("M004/two.png", "image/png"), make("M004/two.json", "application/json"),
    make("M004/audio/walk/steps.ogg", "audio/ogg")
  ]);
  assert.equal(candidates.length, 2);
  assert.ok(candidates.every((candidate) => candidate.errors.some((message) => message.includes("عدة ملفات Atlas"))));
});


test("Atlas validation maps every known import and combat error to a specific category", () => {
  assert.equal(atlasValidationCategory("MISMATCHED_FILES"), "ملفات Atlas غير متطابقة");
  assert.equal(atlasValidationCategory("INVALID_COMBAT_CONFIG"), "إعدادات القتال غير صالحة");
  assert.equal(atlasValidationCategory("INVALID_ATLAS_EDIT_RESOLUTION"), "قرار تعارض Atlas غير صالح");
});
