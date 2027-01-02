import { getAtlasAudioStates, buildAtlasAudioCueMetadata, getAtlasAudioValidationErrors } from "../../game/studio/atlasAudioCues.mjs";
import { STUDIO_MAX_UPLOAD_BYTES } from "../../game/studio/assetTypes.mjs";
import { parseAtlasImport } from "../../game/studio/atlasImporter.mjs";

export function atlasFileStem(filename) {
  return String(filename || "").replace(/\.[^.]+$/, "").toLowerCase();
}

function atlasPairStem(filename) {
  return atlasFileStem(filename).replace(/\s*\(\d+\)$/, "");
}

export function normalizeAtlasId(value) {
  return atlasFileStem(value).normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 64);
}

function readJson(file) {
  return file.text().then((text) => {
    try { return JSON.parse(text); }
    catch (error) {
      throw Object.assign(new SyntaxError("Invalid JSON in " + file.name + ": " + error.message), { code: "INVALID_JSON" });
    }
  });
}

export function atlasValidationCategory(code) {
  return ({
    UNSUPPORTED_FORMAT: "صيغة JSON غير مدعومة",
    INVALID_JSON: "JSON غير صالح",
    INVALID_STRUCTURE: "بنية JSON غير صالحة",
    DIMENSION_MISMATCH: "أبعاد Atlas غير متطابقة",
    INVALID_FRAME_BOUNDARIES: "إطارات خارج الحدود",
    INVALID_ANIMATION_SEQUENCE: "تسلسل أنيميشن غير صالح",
    INVALID_COMBAT_CONFIG: "إعدادات القتال غير صالحة",
    INVALID_ATLAS_EDIT_RESOLUTION: "قرار تعارض Atlas غير صالح",
    MISMATCHED_FILES: "ملفات Atlas غير متطابقة",
    INVALID_IMAGE: "تعذر قراءة أبعاد الصورة"
  })[code] || "تعذر التحقق من Atlas";
}

export function atlasValidationFailure(error) {
  return {
    valid: false,
    code: error?.code || "INVALID_STRUCTURE",
    category: atlasValidationCategory(error?.code),
    message: typeof error?.message === "string" ? error.message : (typeof error?.data === "string" ? error.data : "تعذر التحقق من ملفات Atlas."),
    format: error?.format,
    declaredDimensions: error?.declaredDimensions,
    actualDimensions: error?.actualDimensions,
    outOfBoundsFrames: error?.outOfBoundsFrames,
    frameCount: error?.frameCount,
    stateCount: error?.stateCount,
    states: error?.states,
    fps: error?.fps
  };
}

export function isAtlasReimportConflict(error) {
  return error?.code === "ATLAS_MANUAL_EDITS_CONFIRMATION_REQUIRED" &&
    Array.isArray(error.conflicts) && error.conflicts.length > 0;
}

export function isAtlasExistingAssetConfirmationRequired(error) {
  return error?.code === "ATLAS_REIMPORT_CONFIRMATION_REQUIRED" &&
    typeof error.asset?.id === "string" && error.asset.id.length > 0;
}

export async function validateAtlasFiles(image, metadata, animations = null) {
  if (!image || !metadata) return { valid: false, message: "اختر صورة Atlas وملف JSON مطابقاً لها." };
  if (![image, metadata, ...(animations ? [animations] : [])].every((file) => file.size > 0 && file.size <= STUDIO_MAX_UPLOAD_BYTES)) {
    return { valid: false, message: "يجب أن يكون حجم كل ملف بين 1 بايت و8 MB." };
  }
  if (!/\.(png|webp)$/i.test(image.name) || (image.type && !["image/png", "image/webp"].includes(image.type))) {
    return { valid: false, message: "صورة Atlas يجب أن تكون PNG أو WebP." };
  }
  if (![metadata, ...(animations ? [animations] : [])].every((file) =>
    /\.json$/i.test(file.name) && (!file.type || ["application/json", "text/json"].includes(file.type))
  )) {
    return { valid: false, message: "ملفات البيانات المصاحبة يجب أن تكون JSON." };
  }

  let atlasJson;
  let animationJson;
  [atlasJson, animationJson] = await Promise.all([
    readJson(metadata),
    animations ? readJson(animations) : Promise.resolve(null)
  ]);
  const declaredImage = typeof atlasJson?.file === "string"
    ? atlasJson.file.replace(/\\/g, "/").split("/").pop().toLowerCase()
    : "";
  if (atlasPairStem(image.name) !== atlasPairStem(metadata.name) &&
      declaredImage !== String(image.name).toLowerCase()) {
    return { valid: false, code: "MISMATCHED_FILES", category: "ملفات غير متطابقة", message: "اسم الصورة وملف JSON يجب أن يتطابقا تماماً، أو يجب أن يشير حقل file في JSON صراحةً إلى اسم الصورة." };
  }
  if (animations && ![
    atlasFileStem(image.name) + ".animations",
    atlasFileStem(image.name) + "-animations",
    atlasFileStem(image.name)
  ].includes(atlasFileStem(animations.name))) {
    return { valid: false, code: "MISMATCHED_FILES", category: "ملف أنيميشن غير مطابق", message: "ملف الأنيميشن المنفصل يجب أن يطابق اسم الصورة (مع لاحقة .animations أو -animations اختيارياً)." };
  }

  let bitmap;
  try { bitmap = await createImageBitmap(image); }
  catch (error) {
    throw Object.assign(new TypeError("Image content is invalid or could not be decoded: " + error.message), { code: "INVALID_IMAGE" });
  }
  try {
    let parsed;
    try {
      parsed = parseAtlasImport({
        imageDimensions: { width: bitmap.width, height: bitmap.height },
        metadata: atlasJson,
        animations: animationJson
      });
    } catch (error) {
      throw Object.assign(error, { actualDimensions: { width: bitmap.width, height: bitmap.height } });
    }
    const stateSummaries = Object.entries(parsed.animations).map(([name, animation]) => ({
      name, sequenceLength: animation.frames.length, fps: animation.fps
    }));
    const declaredDimensions = parsed.frameConfig?.atlasWidth
      ? { width: parsed.frameConfig.atlasWidth, height: parsed.frameConfig.atlasHeight }
      : parsed.dimensions;
    const details = {
      format: parsed.format,
      actualDimensions: { width: bitmap.width, height: bitmap.height },
      declaredDimensions,
      frameCount: parsed.frames.length,
      stateCount: stateSummaries.length,
      states: stateSummaries,
      fps: parsed.frameConfig?.fps || stateSummaries[0]?.fps || null,
      warnings: parsed.warnings || []
    };
    return {
      valid: true,
      category: "تم التحقق من Atlas",
      message: parsed.format + " · " + parsed.frames.length + " إطاراً · " + stateSummaries.length +
        " حركات · صورة " + bitmap.width + "×" + bitmap.height +
        (parsed.frameConfig?.atlasWidth ? " · أبعاد معلنة " + parsed.frameConfig.atlasWidth + "×" + parsed.frameConfig.atlasHeight : ""),
      ...details,
      parsed
    };
  } finally {
    bitmap.close();
  }
}

function addGroupFile(groups, key, kind, file) {
  const group = groups.get(key) || { key, images: [], metadata: [], animations: [], unsupportedImages: [] };
  group[kind].push(file);
  groups.set(key, group);
}

const AUDIO_MIME_BY_EXTENSION = Object.freeze({ mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", m4a: "audio/mp4" });
const AUDIO_STATES = new Set([...getAtlasAudioStates("plant"), ...getAtlasAudioStates("monster")]);
const AUDIO_STATE_PATTERN = [...AUDIO_STATES].sort((a, b) => b.length - a.length).join("|");

const ZIP_CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let value = 0; value < 256; value += 1) {
    let crc = value;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    table[value] = crc >>> 0;
  }
  return table;
})();
function zipCrc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ ZIP_CRC_TABLE[(crc ^ byte) & 0xff];
  return (crc ^ 0xffffffff) >>> 0;
}

export async function expandAtlasZip(file, {
  maxEntries = 500, maxFileBytes = STUDIO_MAX_UPLOAD_BYTES, maxTotalBytes = 64 * 1024 * 1024
} = {}) {
  if (!file || file.size < 22 || file.size > maxTotalBytes) throw new TypeError("ملف ZIP فارغ أو يتجاوز الحد المسموح.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (offset) => view.getUint16(offset, true);
  const u32 = (offset) => view.getUint32(offset, true);
  let eocd = -1;
  for (let offset = Math.max(0, bytes.length - 65557); offset <= bytes.length - 22; offset += 1) {
    if (u32(offset) === 0x06054b50) eocd = offset;
  }
  if (eocd < 0) throw new TypeError("بنية ZIP غير صالحة: لم يُعثر على سجل النهاية.");
  if (u16(eocd + 4) !== 0 || u16(eocd + 6) !== 0) throw new TypeError("ملفات ZIP متعددة الأقراص غير مدعومة.");
  const entries = u16(eocd + 10);
  if (u16(eocd + 8) !== entries) throw new TypeError("عدد سجلات ZIP على القرص غير متطابق.");
  const centralSize = u32(eocd + 12);
  const centralOffset = u32(eocd + 16);
  if (entries > maxEntries || entries === 0xffff || centralOffset === 0xffffffff || centralSize === 0xffffffff) {
    throw new TypeError("عدد ملفات ZIP كبير أو يستخدم ZIP64 غير المدعوم.");
  }
  if (centralOffset + centralSize > eocd || centralOffset < 0) throw new TypeError("فهرس ZIP خارج حدود الملف.");
  const output = [];
  const seenPaths = new Set();
  let cursor = centralOffset;
  let total = 0;
  for (let index = 0; index < entries; index += 1) {
    if (cursor + 46 > bytes.length || u32(cursor) !== 0x02014b50) throw new TypeError("سجل ملف ZIP غير صالح.");
    const madeBy = u16(cursor + 4);
    const flags = u16(cursor + 8);
    const method = u16(cursor + 10);
    const expectedCrc = u32(cursor + 16);
    const compressedSize = u32(cursor + 20);
    const uncompressedSize = u32(cursor + 24);
    const nameLength = u16(cursor + 28);
    const extraLength = u16(cursor + 30);
    const commentLength = u16(cursor + 32);
    const externalAttributes = u32(cursor + 38);
    const localOffset = u32(cursor + 42);
    const nameStart = cursor + 46;
    const recordEnd = nameStart + nameLength + extraLength + commentLength;
    if (recordEnd > bytes.length || !nameLength) throw new TypeError("اسم ملف ZIP غير صالح.");
    let name;
    try {
      name = new TextDecoder((flags & 0x0800) ? "utf-8" : "windows-1252", { fatal: true })
        .decode(bytes.subarray(nameStart, nameStart + nameLength));
    } catch { throw new TypeError("اسم ملف ZIP يحتوي ترميزاً غير صالح."); }
    cursor = recordEnd;
    if (name.endsWith("/")) continue;
    const normalized = name.replace(/\\/g, "/");
    const segments = normalized.split("/");
    const duplicateKey = normalized.toLowerCase();
    if (seenPaths.has(duplicateKey)) throw new TypeError("مسار مكرر داخل ZIP: " + name);
    seenPaths.add(duplicateKey);
    const unixMode = (madeBy >> 8) === 3 ? (externalAttributes >>> 16) & 0xf000 : 0;
    if (normalized.startsWith("/") || /^[a-z]:/i.test(normalized) ||
        segments.some((part) => !part || part === "." || part === "..") || unixMode === 0xa000) {
      throw new TypeError("مسار ZIP غير آمن: " + name);
    }
    if (flags & 0x0001) throw new TypeError("ملفات ZIP المشفرة غير مدعومة: " + name);
    if (![0, 8].includes(method)) throw new TypeError("طريقة ضغط ZIP غير مدعومة: " + name);
    if ([compressedSize, uncompressedSize, localOffset].includes(0xffffffff)) throw new TypeError("ZIP64 غير مدعوم.");
    if (uncompressedSize > maxFileBytes || compressedSize > maxFileBytes) throw new TypeError("ملف داخل ZIP يتجاوز 8 MB: " + name);
    total += uncompressedSize;
    if (total > maxTotalBytes) throw new TypeError("الحجم الإجمالي بعد فك ZIP يتجاوز الحد المسموح.");
    if (localOffset + 30 > bytes.length || u32(localOffset) !== 0x04034b50 ||
        u16(localOffset + 6) !== flags || u16(localOffset + 8) !== method) {
      throw new TypeError("ترويسة الملف المحلي غير صالحة: " + name);
    }
    const localNameLength = u16(localOffset + 26);
    const localExtraLength = u16(localOffset + 28);
    const localNameStart = localOffset + 30;
    const localName = new TextDecoder((flags & 0x0800) ? "utf-8" : "windows-1252").decode(bytes.subarray(localNameStart, localNameStart + localNameLength));
    if (localName.replace(/\\\\/g, "/") !== normalized) throw new TypeError("اسم الملف المحلي لا يطابق فهرس ZIP: " + name);
    const dataStart = localNameStart + localNameLength + localExtraLength;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.length) throw new TypeError("بيانات ZIP مبتورة: " + name);
    let content = bytes.slice(dataStart, dataEnd);
    if (method === 8) {
      if (typeof DecompressionStream !== "function") throw new TypeError("متصفحك لا يدعم فك ضغط ZIP؛ استخدم اختيار المجلد.");
      try {
        const stream = new Blob([content]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
        const reader = stream.getReader();
        const chunks = [];
        let actualSize = 0;
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          actualSize += part.value.byteLength;
          if (actualSize > uncompressedSize || actualSize > maxFileBytes) {
            await reader.cancel();
            throw new TypeError("حجم الملف بعد فك الضغط تجاوز الحجم المعلن: " + name);
          }
          chunks.push(part.value);
        }
        content = new Uint8Array(actualSize);
        let offset = 0;
        for (const chunk of chunks) { content.set(chunk, offset); offset += chunk.byteLength; }
      } catch (error) {
        if (error instanceof TypeError && error.message.includes("تجاوز")) throw error;
        throw new TypeError("تعذر فك ضغط الملف داخل ZIP: " + name);
      }
    }
    if (content.length !== uncompressedSize) throw new TypeError("حجم الملف بعد فك الضغط غير مطابق: " + name);
    if (zipCrc32(content) !== expectedCrc) throw new TypeError("فشل التحقق من سلامة الملف داخل ZIP: " + name);
    const extension = name.split(".").pop().toLowerCase();
    const mime = ({ png: "image/png", webp: "image/webp", json: "application/json", mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", m4a: "audio/mp4" })[extension] || "application/octet-stream";
    const extracted = new File([content], segments[segments.length - 1], { type: mime });
    Object.defineProperty(extracted, "webkitRelativePath", { value: "ZIP/" + normalized });
    output.push(extracted);
  }
  if (cursor > centralOffset + centralSize) throw new TypeError("فهرس ZIP تجاوز الحجم المعلن.");
  if (!output.length) throw new TypeError("ملف ZIP لا يحتوي ملفات قابلة للاستيراد.");
  return output;
}

export function inferAtlasCharacterType(folderKey) {
  const segments = String(folderKey || "").replace(/\\\\/g, "/").split("/").map((part) => part.trim().toLowerCase());
  if (segments.some((part) => ["farmer", "farmers", "مزارع", "مزارعين"].includes(part))) return "farmer";
  if (segments.some((part) => ["monster", "monsters", "وحش", "وحوش"].includes(part))) return "monster";
  if (segments.some((part) => ["plant", "plants", "نبات", "نباتات"].includes(part))) return "plant";
  return "";
}

export function groupAtlasFolderFiles(files) {
  const selectedFiles = Array.from(files || []);
  if (selectedFiles.length > 500) throw new TypeError("الحد الأقصى 500 ملف في الحزمة.");
  const selectedBytes = selectedFiles.reduce((sum, file) => sum + (Number(file?.size) || 0), 0);
  if (selectedBytes > 64 * 1024 * 1024) throw new TypeError("الحجم الإجمالي للملفات يتجاوز 64 MB.");
  const groups = new Map();
  const audioByFolder = new Map();
  const unsupportedAudioByFolder = new Map();
  const skippedAudioByFolder = new Map();
  for (const file of selectedFiles) {
    const relative = String(file.webkitRelativePath || file.name).replace(/\\/g, "/");
    const parts = relative.split("/");
    const filename = parts.pop() || "";
    const directory = parts.length > 1 ? parts.slice(1).join("/") : "";
    const lower = filename.toLowerCase();
    const groupKey = (stem) => (directory ? directory + "/" : "") + stem;
    const audioIndex = parts.findIndex((part) => part.toLowerCase() === "audio");
    if (audioIndex >= 0) {
      const stateFolder = parts[audioIndex + 1]?.toLowerCase();
      const folder = parts.slice(1, audioIndex).join("/").toLowerCase();
      // Match the audio formats accepted by the saved Studio audio manager.
      if (!/\.(?:mp3|wav|ogg|m4a)$/i.test(filename)) {
        const skipped = skippedAudioByFolder.get(folder) || [];
        skipped.push(filename);
        skippedAudioByFolder.set(folder, skipped);
        continue;
      }
      const supportedAudio = true;
      const directAudioFile = audioIndex === parts.length - 1;
      const filenameState = filename.match(new RegExp("(?:^|[._ -])(" + AUDIO_STATE_PATTERN + ")(?=\\.[^.]+$)", "i"))?.[1]?.toLowerCase();
      const state = directAudioFile ? filenameState : stateFolder;
      const validLayout = directAudioFile || audioIndex === parts.length - 2;
      if (validLayout && AUDIO_STATES.has(state) && supportedAudio) {
        const entries = audioByFolder.get(folder) || [];
        entries.push({ state, file, frameIndex: 0, atMs: 0, loop: state === "walk" });
        audioByFolder.set(folder, entries);
      } else {
        const unsupported = unsupportedAudioByFolder.get(folder) || [];
        unsupported.push(filename);
        unsupportedAudioByFolder.set(folder, unsupported);
      }
      continue;
    }
    const animationMatch = lower.match(/^(.*?)(?:\.animations|-animations)\.json$/);
    if (animationMatch) addGroupFile(groups, groupKey(atlasPairStem(animationMatch[1])).toLowerCase(), "animations", file);
    else if (/\.(png|webp)$/i.test(filename)) addGroupFile(groups, groupKey(atlasPairStem(filename)).toLowerCase(), "images", file);
    else if (/\.(jpe?g|gif)$/i.test(filename)) addGroupFile(groups, groupKey(atlasPairStem(filename)).toLowerCase(), "unsupportedImages", file);
    else if (/\.json$/i.test(filename)) addGroupFile(groups, groupKey(atlasPairStem(filename)).toLowerCase(), "metadata", file);
  }

  const audioFolders = new Set([...audioByFolder.keys(), ...unsupportedAudioByFolder.keys(), ...skippedAudioByFolder.keys()]);
  const folderForGroup = (group) => group.key.includes("/") ? group.key.slice(0, group.key.lastIndexOf("/")) : "";
  for (const folder of audioFolders) {
    if (![...groups.values()].some((group) => folderForGroup(group) === folder)) {
      const key = folder ? folder + "/audio-only" : "audio-only";
      groups.set(key, { key, images: [], metadata: [], animations: [], unsupportedImages: [] });
    }
  }
  const groupCountsByFolder = new Map();
  for (const group of groups.values()) {
    const folder = folderForGroup(group);
    groupCountsByFolder.set(folder, (groupCountsByFolder.get(folder) || 0) + 1);
  }

  return [...groups.values()].map((group) => {
    const image = group.images[0] || null;
    const metadata = group.metadata[0] || null;
    const animations = group.animations[0] || null;
    const errors = [];
    if (group.images.length > 1) errors.push("توجد عدة صور بالاسم الأساسي نفسه.");
    if (group.unsupportedImages.length) errors.push("الصورة ليست PNG أو WebP.");
    if (group.metadata.length > 1) errors.push("توجد عدة ملفات JSON للبيانات بالاسم الأساسي نفسه.");
    if (group.animations.length > 1) errors.push("توجد عدة ملفات أنيميشن بالاسم الأساسي نفسه.");
    if (!image) errors.push("لم يتم العثور على صورة PNG أو WebP مطابقة.");
    if (!metadata) errors.push("لم يتم العثور على ملف JSON مطابق للصورة.");
    const folder = group.key.includes("/") ? group.key.slice(0, group.key.lastIndexOf("/")) : "";
    const relativeName = String(image?.webkitRelativePath || metadata?.webkitRelativePath || group.key).replace(/\\\\/g, "/");
    const filename = relativeName.split("/").pop() || group.key.split("/").pop();
    const filenameId = normalizeAtlasId(atlasFileStem(filename));
    const folderId = normalizeAtlasId(folder.split("/").pop() || "");
    // Avoid repeating a character's folder name when the Atlas filename already starts with it.
    const id = folderId && (filenameId === folderId || filenameId.startsWith(folderId + "-"))
      ? filenameId
      : normalizeAtlasId(group.key);
    const audioFiles = [...(audioByFolder.get(folder) || [])]
      .sort((a, b) => a.state.localeCompare(b.state) || a.file.name.localeCompare(b.file.name));
    if (audioFiles.length && groupCountsByFolder.get(folder) > 1) {
      errors.push("توجد عدة ملفات Atlas في مجلد الشخصية نفسه؛ لا يمكن تحديد الشخصية المالكة للأصوات تلقائياً.");
    }
    for (const unsupported of unsupportedAudioByFolder.get(folder) || []) errors.push("ملف صوت غير مدعوم أو موضوع في مجلد حالة غير صحيح: " + unsupported);
    if (audioFiles.length > 16) errors.push("الحد الأقصى 16 ملف صوتي للشخصية.");
    for (const entry of audioFiles) {
      const extension = entry.file.name.split(".").pop().toLowerCase();
      const expectedMime = AUDIO_MIME_BY_EXTENSION[extension];
      const actualMime = entry.file.type === "application/octet-stream" ? expectedMime : entry.file.type;
      if (!expectedMime || (actualMime && actualMime !== "application/octet-stream" && actualMime !== expectedMime)) errors.push("صيغة ملف الصوت غير متطابقة: " + entry.file.name);
      if (!entry.file.size || entry.file.size > STUDIO_MAX_UPLOAD_BYTES) errors.push("يجب أن يكون حجم كل ملف صوتي بين 1 بايت و8 MB: " + entry.file.name);
    }
    if (!id) errors.push("تعذر إنشاء معرّف صالح من اسم الملف.");
    return {
      key: group.key, image, metadata, animations, audioFiles, id,
      warnings: [...(skippedAudioByFolder.get(folder) || [])].map((skipped) => skipped + ": لم يُستورد؛ الصيغ المدعومة هي MP3 وWAV وOGG وM4A."),
      name: atlasFileStem(filename).replace(/[-_]+/g, " "),
      errors, validation: { valid: false, message: errors.join(" ") || "جارٍ التحقق…" }, result: null
    };
  });
}

export async function uploadAtlasFiles(candidate, atlasEditResolution = null) {
  if (atlasEditResolution != null && !["keep", "apply"].includes(atlasEditResolution)) {
    throw new TypeError('atlasEditResolution must be "keep" or "apply".');
  }
  const form = new FormData();
  const characterName = String(candidate.name || "").trim();
  if (!characterName) throw new TypeError("اسم الشخصية مطلوب قبل الاستيراد.");
  form.set("type", candidate.type);
  form.set("name", characterName);
  form.set("replaceAtlas", "false");
  if (candidate.combatSettings && typeof candidate.combatSettings === "object") {
    form.set("behavior", String(candidate.combatSettings.behavior || "melee"));
    form.set("combatSettings", JSON.stringify(candidate.combatSettings));
  }
  if (candidate.type === "monster" && candidate.unifiedCombatProfile && typeof candidate.unifiedCombatProfile === "object") {
    form.set("unifiedMonsterCombatProfile", JSON.stringify(candidate.unifiedCombatProfile));
  }
  if (candidate.projectileAssetId) {
    form.set("behavior", "projectile");
    form.set("projectileAssetId", String(candidate.projectileAssetId));
    form.set("projectileAttachment", JSON.stringify(
      candidate.projectileAttachment ||
      candidate.fxProfile?.profile?.projectileAttachment ||
      { anchor: { x: 0.22, y: 0.52 }, scale: 1, flipX: false }
    ));
    form.set("projectileLoadout", JSON.stringify({
      fxProfile: candidate.fxProfile || null,
      combat: candidate.projectileCombat || null,
      effects: Array.isArray(candidate.effects) ? candidate.effects : []
    }));
  }
  if (candidate.gameScaleEdited === true) form.set("gameScalePercent", String(candidate.gameScalePercent));
  if (candidate.facingDirectionEdited === true) form.set("flipX", candidate.flipX === true ? "true" : "false");
  form.set("atlasImage", candidate.image);
  form.set("atlasMetadata", candidate.metadata);
  if (candidate.animations) form.set("atlasAnimationMetadata", candidate.animations);
  if (candidate.animationDraftEdited === true && candidate.parsedAnimations) {
    form.set("atlasAnimationDraft", JSON.stringify(candidate.parsedAnimations));
  }
  if (candidate.atlasCombatEdited === true) {
    form.set("atlasCombatDraft", JSON.stringify(candidate.validation?.parsed?.atlasCombat ?? null));
  }
  if (candidate.audioFiles?.length) {
    const parsedAnimations = candidate.parsedAnimations || candidate.validation?.parsed?.animations || {};
    const cueMetadata = buildAtlasAudioCueMetadata(candidate.audioFiles, candidate.type, parsedAnimations,
      candidate.fps || candidate.validation?.parsed?.frameConfig?.fps || 10);
    const audioErrors = getAtlasAudioValidationErrors(candidate.type, candidate.audioFiles, parsedAnimations);
    if (audioErrors.length) throw new TypeError(audioErrors.join(" "));
    form.set("atlasAudioStates", JSON.stringify(candidate.audioFiles.map(({ state }) => state)));
    form.set("atlasAudioCues", JSON.stringify(cueMetadata));
    for (const entry of candidate.audioFiles) form.append("atlasAudio", entry.file, entry.file.name);
  }
  if (atlasEditResolution) form.set("atlasEditResolution", atlasEditResolution);
  const response = await fetch("/api/studio/assets", {
    method: "POST",
    credentials: "same-origin",
    body: form
  });
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error("تعذر قراءة استجابة خادم Studio لاستيراد Atlas.");
  }
  if (!response.ok) {
    throw Object.assign(new Error(response.status === 401 ? "انتهت جلسة Studio أو لم تعد صالحة. سجّل الدخول مجدداً لمتابعة الاستيراد." : (result.error || "تعذر استيراد Atlas.")), {
      code: response.status === 401 ? "STUDIO_SESSION_EXPIRED" : result.code,
      details: result.details,
      asset: result.asset,
      canRestore: result.canRestore === true,
      requestedType: result.requestedType,
      conflicts: result.conflicts,
      choices: result.choices,
      status: response.status
    });
  }
  return result;
}
