import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { EFFECT_LIBRARY } from "../vfx/effects/effectLibrary.mjs";

const CORE_JSON = [
  "game/data/studioAssetRegistry.json",
  "game/data/stageEncounterConfig.json",
  "game/data/sound-assets.json",
  "game/data/effect-sound-assets.json",
  "public/assets/studio-plant-catalog.json",
  "public/assets/studio-monster-catalog.json",
  "public/assets/studio-background-catalog.json",
  "public/assets/asset-manifest.json",
  "public/assets/asset-audit.json"
];
const SOURCE_DIRS = ["game", "app", "scripts"];
const CODE_EXTENSIONS = new Set([".js", ".jsx", ".mjs"]);
const PRODUCTION_JSON_ALLOWLIST = new Set(CORE_JSON);
const REQUIRED_DELETE_SOURCES = new Set([
  "game/data/studioAssetRegistry.json",
  "game/data/stageEncounterConfig.json",
  "public/assets/studio-plant-catalog.json",
  "public/assets/studio-monster-catalog.json",
  "public/assets/studio-background-catalog.json"
]);

async function walkFiles(directory, root, output) {
  let entries;
  try { entries = await readdir(directory, { withFileTypes: true }); }
  catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  for (const entry of entries) {
    if (entry.name === "node_modules" || entry.name === ".next" || entry.name === ".git" || entry.name === "coverage") continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walkFiles(absolute, root, output);
    else if (entry.isFile()) output.push({ absolute, relative: path.relative(root, absolute).replaceAll("\\", "/") });
  }
}

async function readUtf8(filePath) {
  try { return await readFile(filePath, "utf8"); }
  catch (error) { if (error.code === "ENOENT") return null; throw error; }
}

function collectAssetRecords(registry, dataSources, mode, effectLibrary = []) {
  const byId = new Map();
  const referenceById = new Map();
  for (const asset of Array.isArray(registry?.assets) ? registry.assets : []) {
    if (!asset?.id) continue;
    referenceById.set(String(asset.id), { ...asset });
    // Owned child records remain part of their parent's deletion closure even
    // when archived or unpublished; ownerAssetId is the canonical relation.
    const isOwnedChild = Boolean(asset.ownerAssetId);
    if (asset.status === "archived" && !isOwnedChild) continue;
    if (mode === "production-release" && asset.status !== "published" && !isOwnedChild) continue;
    byId.set(String(asset.id), { ...asset });
  }
  const catalogs = [
    ["public/assets/studio-plant-catalog.json", "plants", "plant"],
    ["public/assets/studio-monster-catalog.json", "monsters", "monster"],
    ["public/assets/studio-background-catalog.json", "backgrounds", "background"]
  ];
  if (mode === "local-draft") catalogs.push(["public/assets/studio-test/plant-catalog.json", "plants", "plant"]);
  for (const [source, collection, type] of catalogs) {
    const rows = dataSources[source]?.[collection];
    for (const row of Array.isArray(rows) ? rows : []) {
      if (!row?.id) continue;
      const id = String(row.id);
      const existing = byId.get(id);
      const status = mode === "production-release" ? "published" : existing?.status || "published";
      byId.set(id, { ...row, ...existing, id, type: existing?.type || type, status });
      const referenceExisting = referenceById.get(id);
      referenceById.set(id, { ...row, ...referenceExisting, id, type: referenceExisting?.type || type, status: referenceExisting?.status || status });
    }
  }
  for (const source of ["game/data/sound-assets.json", "game/data/effect-sound-assets.json"]) {
    const rows = dataSources[source]?.assets || dataSources[source]?.sounds || [];
    for (const row of Array.isArray(rows) ? rows : []) {
      const id = row?.id || row?.key;
      if (id && row?.path && !byId.has(String(id))) byId.set(String(id), { ...row, id: String(id), type: "audio", status: "published" });
      if (id && row?.path && !referenceById.has(String(id))) referenceById.set(String(id), { ...row, id: String(id), type: "audio", status: "published" });
    }
  }
  for (const effect of effectLibrary) {
    if (byId.has(String(effect.id))) continue;
    const sound = effect.sound;
    const soundPath = sound && dataSources["game/data/effect-sound-assets.json"]?.assets?.find((row) => row.key === sound.key)?.path;
    const effectRecord = {
      id: String(effect.id), type: "effect", name: effect.nameAr,
      path: `/assets/vfx-icons/${effect.id}.svg`, status: "published",
      sound: sound ? { ...sound, path: soundPath || "", ownership: "external" } : null
    };
    byId.set(String(effect.id), effectRecord);
    referenceById.set(String(effect.id), effectRecord);
  }
  return { assets: [...byId.values()], referenceAssets: [...referenceById.values()] };
}

function aliasesFor(assets, targetId) {
  const target = assets.find((asset) => String(asset.id) === String(targetId));
  const values = [
    ...(Array.isArray(target?.aliases) ? target.aliases : []),
    ...(Array.isArray(target?.legacyIds) ? target.legacyIds : []),
    ...(Array.isArray(target?.identity?.aliases) ? target.identity.aliases : [])
  ];
  return [...new Set(values.filter((value) => typeof value === "string" && value.trim()).map((value) => value.trim()))];
}

function propertyName(node) {
  if (!node) return "";
  if (node.type === "Property") return node.key?.name || node.key?.value || "property";
  if (node.type === "VariableDeclarator") return node.id?.name || "constant";
  if (node.type === "ImportDeclaration") return "import";
  if (node.type === "CallExpression") return node.callee?.name || node.callee?.property?.name || "call";
  return node.type;
}

function hasNumericIdentityContext(ancestors) {
  const identityProperties = new Set(["id", "assetid", "monsterid", "plantid", "entityid", "targetid", "sourceid"]);
  const property = [...ancestors].reverse().find((node) => node.type === "Property");
  const propertyKey = property ? String(propertyName(property)).toLowerCase() : "";
  if (identityProperties.has(propertyKey)) return true;
  const declaration = [...ancestors].reverse().find((node) => node.type === "VariableDeclarator");
  if (/(asset|monster|plant|entity|stage|roster).*id/i.test(declaration?.id?.name || "")) return true;
  const call = [...ancestors].reverse().find((node) => node.type === "CallExpression");
  return /(asset|monster|plant|entity|stage|roster)/i.test(propertyName(call));
}

function scanAstReferences(ast, source, entityId, identityValues, paths) {
  const references = [];
  const identitySet = new Set(identityValues);
  const pathSet = new Set(paths);
  function visit(node, ancestors = []) {
    if (!node || typeof node !== "object") return;
    if (node.type === "Literal" && typeof node.value === "string") {
      const shortNumericId = /^\d{1,3}$/.test(String(entityId));
      const isIdentity = identitySet.has(node.value) &&
        (!shortNumericId || node.value !== String(entityId) || hasNumericIdentityContext(ancestors));
      const isPath = pathSet.has(node.value);
      if (isIdentity || isPath) {
        const owner = [...ancestors].reverse().find((item) => ["Property", "VariableDeclarator", "ImportDeclaration", "CallExpression", "ArrayExpression"].includes(item.type));
        references.push({
          entityId: String(entityId), matchedValue: node.value,
          relation: "static-" + propertyName(owner), source: "code-ast:" + source,
          file: source, line: node.loc?.start?.line || null, column: node.loc?.start?.column || null
        });
      }
    }
    if (node.type === "TemplateLiteral") {
      const quasiText = node.quasis?.map((part) => part.value?.cooked || "").join("") || "";
      const shortNumericId = /^\d{1,3}$/.test(String(entityId));
      const exactIdentityMatch = identitySet.has(quasiText) &&
        (!shortNumericId || quasiText !== String(entityId) || hasNumericIdentityContext(ancestors));
      const dynamicIdentityMatch = identityValues.some((value) =>
        quasiText.includes(value) && (!shortNumericId || value !== String(entityId) || hasNumericIdentityContext(ancestors))
      );
      if (!node.expressions?.length && (exactIdentityMatch || pathSet.has(quasiText))) {
        references.push({ entityId: String(entityId), matchedValue: quasiText, relation: "static-template-reference", source: "code-ast:" + source, file: source, line: node.loc?.start?.line || null });
      } else if (dynamicIdentityMatch || paths.some((value) => quasiText.includes(value))) {
        references.push({ entityId: String(entityId), relation: "dynamic-template-reference", source: "unresolved-code-ast:" + source, file: source, line: node.loc?.start?.line || null, unresolved: true });
      }
    }
    for (const [key, value] of Object.entries(node)) {
      if (["parent", "loc", "range", "tokens", "comments"].includes(key)) continue;
      if (Array.isArray(value)) value.forEach((child) => child && typeof child.type === "string" && visit(child, [...ancestors, node]));
      else if (value && typeof value.type === "string") visit(value, [...ancestors, node]);
    }
  }
  visit(ast);
  return references;
}

function aliasesFromAst(ast, targetId) {
  const aliases = [];
  function visit(node, ancestors = []) {
    if (!node || typeof node !== "object") return;
    if (node.type === "Property" && node.value?.type === "Literal" && String(node.value.value) === String(targetId)) {
      const declaration = [...ancestors].reverse().find((item) => item.type === "VariableDeclarator");
      const key = node.key?.type === "Identifier" ? node.key.name : node.key?.value;
      if (/(alias|identity|canonical|legacy)/i.test(declaration?.id?.name || "") && typeof key === "string" && key !== String(targetId)) aliases.push(key);
    }
    for (const [key, value] of Object.entries(node)) {
      if (["parent", "loc", "range", "tokens", "comments"].includes(key)) continue;
      if (Array.isArray(value)) value.forEach((child) => child && typeof child.type === "string" && visit(child, [...ancestors, node]));
      else if (value && typeof value.type === "string") visit(value, [...ancestors, node]);
    }
  }
  visit(ast);
  return aliases;
}

export async function collectProjectDependencies(entityId, options = {}) {
  const mode = options.mode === "production-release" ? "production-release" : "local-draft";
  const approvedRoot = options.approvedSnapshotRoot || options.productionRoot;
  const root = path.resolve(mode === "production-release" ? approvedRoot || options.projectRoot || process.cwd() : options.projectRoot || process.cwd());
  const files = [];
  for (const relativeDirectory of SOURCE_DIRS) await walkFiles(path.join(root, relativeDirectory), root, files);
  await walkFiles(path.join(root, "public/assets"), root, files);
  const sourceFiles = files.filter((file) => CODE_EXTENSIONS.has(path.extname(file.relative).toLowerCase()));
  const jsonFiles = files.filter((file) => file.relative.endsWith(".json"));
  const dataSources = {};
  const unresolved = [];
  const deferredJsonParseErrors = [];
  const sourceFingerprints = {};
  if (mode === "production-release" && !approvedRoot) unresolved.push({ source: "production-snapshot", reason: "An approved production source snapshot was not supplied; local code and data are not treated as production." });
  const coreSet = new Set(CORE_JSON);
  for (const relative of CORE_JSON) {
    if (mode === "production-release" && relative === "game/data/stageEncounterConfig.json" && !options.approvedStageConfigPath && !options.approvedStageConfig) {
      unresolved.push({ source: relative, reason: "Approved production stage snapshot was not supplied." });
      continue;
    }
    const absolute = relative === "game/data/stageEncounterConfig.json" && options.approvedStageConfigPath
      ? path.resolve(options.approvedStageConfigPath)
      : path.join(root, relative);
    const content = relative === "game/data/stageEncounterConfig.json" && options.approvedStageConfig
      ? JSON.stringify(options.approvedStageConfig)
      : await readUtf8(absolute);
    if (content == null) {
      if (REQUIRED_DELETE_SOURCES.has(relative)) unresolved.push({ source: relative, reason: "Required dependency source is missing." });
      continue;
    }
    sourceFingerprints[relative] = createHash("sha256").update(content).digest("hex");
    try { dataSources[relative] = JSON.parse(content); }
    catch (error) { unresolved.push({ source: relative, reason: "JSON parse failed: " + error.message }); }
  }
  for (const file of jsonFiles) {
    if (coreSet.has(file.relative) || (mode === "production-release" && file.relative.startsWith("public/assets/studio-test/"))) continue;
    if (mode === "production-release" && !PRODUCTION_JSON_ALLOWLIST.has(file.relative) && !(options.approvedDataPaths || []).includes(file.relative)) continue;
    const content = await readUtf8(file.absolute);
    if (content == null) continue;
    sourceFingerprints[file.relative] = createHash("sha256").update(content).digest("hex");
    try { dataSources[file.relative] = JSON.parse(content); }
    catch (error) {
      deferredJsonParseErrors.push({ source: file.relative, content, message: error.message });
    }
  }
  const registry = dataSources["game/data/studioAssetRegistry.json"] || {};
  // The effect library is part of the application source, not a user-selected
  // module path. Import it statically so dependency discovery works in Node,
  // Next.js and restricted module resolvers without evaluating a dynamic path.
  const { assets, referenceAssets } = collectAssetRecords(registry, dataSources, mode, EFFECT_LIBRARY);
  const entity = assets.find((asset) => String(asset.id) === String(entityId));
  const registeredAliases = aliasesFor(assets, entityId);
  const identityValues = [String(entityId), ...registeredAliases];
  const paths = entity ? [entity, ...(Array.isArray(entity.versions) ? entity.versions : [])].flatMap((snapshot) => [
    snapshot.path, snapshot.atlasMetadataPath, snapshot.atlas?.jsonPath, snapshot.atlas?.imagePath,
    snapshot.audio?.path, snapshot.combat?.projectile?.path,
    ...Object.values(snapshot.stateAnimations || {}).map((animation) => animation?.path),
    ...(Array.isArray(snapshot.animationStates) ? snapshot.animationStates.map((animation) => animation?.path) : []),
    ...(Array.isArray(snapshot.dependencies) ? snapshot.dependencies.map((dependency) => typeof dependency === "object" ? dependency.path : null) : []),
    ...Object.values(snapshot.dependencyRefs || {}).flatMap((value) => (Array.isArray(value) ? value : value ? [value] : []).map((dependency) => dependency?.path))
  ]).filter(Boolean) : [];
  const codeReferences = [];
  const parsedSourceFiles = [];
  const parsedAsts = [];
  const deferredCodeParseErrors = [];
  const espree = await import("espree");
  for (const file of mode === "production-release" && !approvedRoot ? [] : sourceFiles) {
    const content = await readUtf8(file.absolute);
    if (content == null) continue;
    sourceFingerprints[file.relative] = createHash("sha256").update(content).digest("hex");
    parsedSourceFiles.push({ path: file.relative, content });
    try {
      const ast = espree.parse(content, { ecmaVersion: "latest", sourceType: "module", loc: true, ecmaFeatures: { jsx: true } });
      parsedAsts.push({ ast, path: file.relative });
    } catch (error) {
      deferredCodeParseErrors.push({ source: file.relative, content, message: error.message });
    }
  }
  const identityAliases = [...new Set([...registeredAliases, ...parsedAsts.flatMap(({ ast }) => aliasesFromAst(ast, entityId))])];
  const allIdentityValues = [String(entityId), ...identityAliases];
  const publishedIds = new Set(assets.map((asset) => String(asset.id)));
  for (const source of parsedAsts) codeReferences.push(...scanAstReferences(source.ast, source.path, entityId, allIdentityValues, paths));
  for (const failure of deferredCodeParseErrors) {
    if (allIdentityValues.some((value) => failure.content.includes(value)) || paths.some((value) => failure.content.includes(value))) {
      unresolved.push({ source: failure.source, reason: "Relevant source could not be parsed as JavaScript: " + failure.message, entityId: String(entityId) });
    }
  }
  for (const failure of deferredJsonParseErrors) {
    if (allIdentityValues.some((value) => failure.content.includes(value))) unresolved.push({ source: failure.source, reason: "Possibly relevant JSON could not be parsed: " + failure.message, entityId: String(entityId) });
  }
  const stageConfig = options.approvedStageConfig || dataSources["game/data/stageEncounterConfig.json"] || null;
  if (options.approvedStageConfig) dataSources["game/data/stageEncounterConfig.json"] = options.approvedStageConfig;
  return {
    mode, projectRoot: root, assets, referenceAssets, stageConfig, dataSources,
    identityAliases,
    sourceFingerprints,
    sourceFiles: parsedSourceFiles, codeReferences, discoveryUnresolved: unresolved,
    discovery: {
      mode, jsonFiles: Object.keys(dataSources), scannedCodeFiles: sourceFiles.length,
      parsedCodeFiles: parsedAsts.length, unparsedCodeFiles: deferredCodeParseErrors.length,
      codeReferences: codeReferences.length, unresolvedSources: unresolved.length,
      excludedTestingAssets: mode === "production-release"
        ? (Array.isArray(registry.assets) ? registry.assets.filter((asset) => asset.status !== "published" && !publishedIds.has(String(asset.id))).map((asset) => asset.id) : [])
        : []
    }
  };
}
