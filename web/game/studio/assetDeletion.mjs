import { safeAssetPath } from "./assetReadiness.mjs";
import { enumerateRecordFiles } from "./assetRecordFiles.mjs";
import { buildAssetDependencyReport, getAssetDependents } from "./assetDependencies.mjs";
import { getStageAssetReferences } from "./stageMonsterReferences.mjs";
import { normalizeStudioLifecycleContext } from "./releaseLifecycle.mjs";
import { createHash } from "node:crypto";
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import * as espree from "espree";

function manifestEntries(manifest) {
  if (Array.isArray(manifest?.assets)) return manifest.assets;
  return Object.values(manifest?.groups || {}).flatMap((items) => Array.isArray(items) ? items : []);
}

export function assetOwnedPaths(asset) {
  return [...new Set(enumerateRecordFiles(asset)
    .filter((file) => file.ownedByRecord)
    .map((file) => file.path)
    .filter(safeAssetPath))];
}


const LOCAL_DELETION_VERIFICATION_DOCUMENTS = [
  { path: "game/data/studioAssetRegistry.json", kind: "registry", required: true },
  { path: "game/data/stageEncounterConfig.json", kind: "references", required: true },
  { path: "public/assets/studio-plant-catalog.json", kind: "catalog", collection: "plants", required: true },
  { path: "public/assets/studio-monster-catalog.json", kind: "catalog", collection: "monsters", required: true },
  { path: "public/assets/studio-background-catalog.json", kind: "catalog", collection: "backgrounds", required: true },
  { path: "public/assets/studio-test/plant-catalog.json", kind: "catalog", collection: "plants", required: false },
  { path: "public/assets/asset-manifest.json", kind: "references", required: false },
  { path: "public/assets/asset-audit.json", kind: "references", required: false }
];

function matchesDeletedReference(value, ids, paths) {
  if (typeof value !== "string") return false;
  if ([...paths].some((assetPath) => value.includes(assetPath))) return true;
  const normalizedValue = value.toLowerCase();
  return [...ids].some((id) => {
    const needle = String(id).toLowerCase();
    let index = normalizedValue.indexOf(needle);
    while (index !== -1) {
      const before = index === 0 ? "" : normalizedValue[index - 1];
      const after = normalizedValue[index + needle.length] || "";
      // Hyphens and underscores are valid identity characters. Treating them
      // as boundaries makes a short ID (for example, "m004") match a
      // different ID that merely contains it (for example, "m004-9-atlas").
      if (!/[a-z0-9_-]/.test(before) && !/[a-z0-9_-]/.test(after)) return true;
      index = normalizedValue.indexOf(needle, index + 1);
    }
    return false;
  });
}

function collectExactDeletionReferences(value, ids, paths, source, pointer = "$", output = []) {
  if (typeof value === "string" && matchesDeletedReference(value, ids, paths)) {
    output.push({ source, pointer, value });
  }
  if (!value || typeof value !== "object") return output;
  for (const [key, child] of Object.entries(value)) {
    if (matchesDeletedReference(key, ids, paths)) {
      output.push({ source, pointer: pointer + "." + key, value: key });
    }
    collectExactDeletionReferences(child, ids, paths, source, pointer + "." + key, output);
  }
  return output;
}

export async function verifyLocalAssetDeletion({ projectRoot = process.cwd(), closureIds = [], filesToDelete = [] } = {}) {
  const root = path.resolve(projectRoot);
  const ids = new Set(closureIds.map(String));
  const paths = new Set(filesToDelete.filter((value) => typeof value === "string" && safeAssetPath(value)));
  const issues = [];

  for (const document of LOCAL_DELETION_VERIFICATION_DOCUMENTS) {
    const absolute = path.join(root, document.path);
    let parsed;
    try {
      parsed = JSON.parse(await readFile(absolute, "utf8"));
    } catch (error) {
      if (error.code === "ENOENT" && !document.required) continue;
      issues.push({ source: document.path, message: error.code === "ENOENT" ? "Required verification document is missing." : "Verification document is unreadable: " + error.message });
      continue;
    }

    if (document.kind === "registry") {
      const remaining = (Array.isArray(parsed?.assets) ? parsed.assets : []).filter((asset) => ids.has(String(asset?.id || "")));
      for (const asset of remaining) issues.push({ source: document.path, message: "Deleted asset remains in the active registry.", value: asset.id });
      continue;
    }
    if (document.kind === "catalog") {
      const remaining = (Array.isArray(parsed?.[document.collection]) ? parsed[document.collection] : []).filter((asset) => ids.has(String(asset?.id || "")));
      for (const asset of remaining) issues.push({ source: document.path, message: "Deleted asset remains in a catalog.", value: asset.id });
      continue;
    }
    issues.push(...collectExactDeletionReferences(parsed, ids, paths, document.path).map((reference) => ({
      ...reference, message: "A deleted identity or file path remains referenced."
    })));
  }

  for (const assetPath of paths) {
    const absolute = path.resolve(root, "public", assetPath.slice(1));
    const publicRoot = path.resolve(root, "public") + path.sep;
    if (!absolute.startsWith(publicRoot)) {
      issues.push({ source: "file", value: assetPath, message: "Deletion path escapes the public assets directory." });
      continue;
    }
    try {
      await access(absolute);
      issues.push({ source: "file", value: assetPath, message: "Deleted file still exists." });
    } catch (error) {
      if (error.code !== "ENOENT") issues.push({ source: "file", value: assetPath, message: "Unable to verify deleted file: " + error.message });
    }
  }

  return { ok: issues.length === 0, issues };
}

export function assetPathStillUsed(assets, assetPath) {
  return (Array.isArray(assets) ? assets : []).some((asset) =>
    enumerateRecordFiles(asset).some((file) => file.path === assetPath)
  );
}

const getReferenceId = (value) => typeof value === "string" ? value : value?.id || value?.assetId || value?.targetId;

export function findStaticCodeReferences(sourceFiles, entityId, paths = [], aliases = []) {
  const id = String(entityId);
  const shortNumericId = /^\d{1,3}$/.test(id);
  const identityValues = [id, ...aliases.map(String)];
  const pathValues = paths.filter((value) => typeof value === "string" && value);
  const references = [];

  const hasNumericIdentityContext = (ancestors) => {
    const identityProperties = new Set(["id", "assetid", "monsterid", "plantid", "entityid", "targetid", "sourceid"]);
    const property = [...ancestors].reverse().find((node) => node.type === "Property");
    const key = property ? String(property.key?.name ?? property.key?.value ?? "").toLowerCase() : "";
    if (identityProperties.has(key)) return true;
    const declaration = [...ancestors].reverse().find((node) => node.type === "VariableDeclarator");
    if (/(asset|monster|plant|entity|stage|roster).*id/i.test(declaration?.id?.name || "")) return true;
    const call = [...ancestors].reverse().find((node) => node.type === "CallExpression");
    return /(asset|monster|plant|entity|stage|roster)/i.test(call?.callee?.name || call?.callee?.property?.name || "");
  };

  for (const file of Array.isArray(sourceFiles) ? sourceFiles : []) {
    const content = typeof file?.content === "string" ? file.content : "";
    if (!content) continue;
    const filePath = String(file.path || "unknown");
    let ast;
    try {
      ast = espree.parse(content, {
        ecmaVersion: "latest",
        sourceType: "module",
        loc: true,
        ecmaFeatures: { jsx: true }
      });
    } catch {
      // Malformed source remains conservative: preserve the old textual
      // blocker rather than treating an unparseable file as reference-free.
      const values = [...identityValues, ...pathValues];
      for (const value of values) {
        if (!value) continue;
        const escaped = String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const match = new RegExp("(?<![a-zA-Z0-9_-])" + escaped + "(?![a-zA-Z0-9_-])").exec(content);
        if (match) references.push({
          entityId: id, matchedValue: String(value), file: filePath,
          line: content.slice(0, match.index).split("\n").length,
          source: "static-source-scan", unresolved: true
        });
      }
      continue;
    }

    const visit = (node, ancestors = []) => {
      if (!node || typeof node !== "object") return;
      if (node.type === "Literal" && typeof node.value === "string") {
        const value = node.value;
        const identityMatch = identityValues.includes(value) &&
          (!shortNumericId || value !== id || hasNumericIdentityContext(ancestors));
        const pathMatch = pathValues.includes(value);
        if (identityMatch || pathMatch) references.push({
          entityId: id, matchedValue: value, file: filePath,
          line: node.loc?.start?.line || null,
          column: node.loc?.start?.column || null,
          source: "static-source-ast"
        });
      } else if (node.type === "TemplateLiteral") {
        const quasiText = node.quasis?.map((part) => part.value?.cooked || "").join("") || "";
        const identityMatch = identityValues.some((value) =>
          quasiText.includes(value) && (!shortNumericId || value !== id || hasNumericIdentityContext(ancestors))
        );
        const pathMatch = pathValues.some((value) => quasiText.includes(value));
        if (identityMatch || pathMatch) {
          references.push({
            entityId: id, matchedValue: quasiText, file: filePath,
            line: node.loc?.start?.line || null,
            column: node.loc?.start?.column || null,
            source: "static-source-ast",
            ...(node.expressions?.length ? { unresolved: true } : {})
          });
        }
      }
      for (const [key, value] of Object.entries(node)) {
        if (["parent", "loc", "range", "tokens", "comments"].includes(key)) continue;
        if (Array.isArray(value)) value.forEach((child) => child && typeof child.type === "string" && visit(child, [...ancestors, node]));
        else if (value && typeof value.type === "string") visit(value, [...ancestors, node]);
      }
    };
    visit(ast);
  }

  return [...new Map(references.map((reference) => [
    JSON.stringify([reference.file, reference.line, reference.column, reference.matchedValue, reference.unresolved]),
    reference
  ])).values()];
}

function findDataReferences(data, entityId, source, paths = [], aliases = []) {
  const found = [];
  const seen = new Set();
  const target = String(entityId);
  const identities = new Set([target, ...aliases.map(String)]);
  function walk(value, path = "$") {
    if (!value || typeof value !== "object" || seen.has(value)) return;
    seen.add(value);
    if (Array.isArray(value)) { value.forEach((item, index) => walk(item, `${path}[${index}]`)); return; }
    for (const [key, item] of Object.entries(value)) {
      const canonicalEntitySource = /studioAssetRegistry|studio-(?:plant|monster|background)-catalog/.test(source);
      const entityDefinition = canonicalEntitySource && value.id != null && identities.has(String(value.id)) && (value.path || value.type);
      const catalogEntityRecord = /studio-(?:plant|monster|background)-catalog/.test(source) && entityDefinition;
      const stableIdMatch = identities.has(String(item)) && !(key === "id" && entityDefinition);
      const pathMatch = ["path", "url", "src", "file", "image", "texture"].includes(key) && typeof item === "string" && paths.includes(item) && !(entityDefinition && key === "path");
      if (stableIdMatch || pathMatch || (catalogEntityRecord && key === "id")) {
        const matchPath = `${path}.${key}`;
        const stageId = /\.stages\.([^.[\]]+)/.exec(matchPath)?.[1];
        const stageRoster = source === "game/data/stageEncounterConfig.json"
          ? (/\.stages\.([^.[\]]+)\.(plants|monsters)\[\d+\]\.id$/.exec(matchPath) || /\.stages\.([^.[\]]+)\.farmerId$/.exec(matchPath))
          : null;
        found.push({
          entityId: target,
          source,
          path: matchPath,
          field: key,
          value: typeof item === "string" ? item : String(item ?? ""),
          ownerEntityId: value.id != null ? String(value.id) : null,
          ownerEntityName: value.name || value.displayName || value.title || (value.id != null ? String(value.id) : null),
          relation: stageRoster ? "managed-stage-roster-reference" : catalogEntityRecord && key === "id" ? "published-catalog-entity" : "data-reference",
          ...(stageId ? { stageId } : {}),
          ...(stageRoster ? { kind: stageRoster[2] === "plants" ? "plant" : stageRoster[2] === "monsters" ? "monster" : "farmer" } : {}),
          record: value
        });
      }
      walk(item, `${path}.${key}`);
    }
  }
  walk(data);
  return found;
}

/**
 * Read-only, context-aware deletion analysis. It intentionally reports static
 * references supplied by the caller instead of trying to rewrite source files.
 */
function planDeletionFromSnapshot(entityId, context = {}) {
  const allAssets = Array.isArray(context.assets) ? context.assets : Array.isArray(context.registry?.assets) ? context.registry.assets : [];
  const mode = normalizeStudioLifecycleContext(context);
  const entity = allAssets.find((item) => String(item?.id) === String(entityId));
  const assets = mode === "production-release"
    ? allAssets.filter((item) => item?.status === "published" || Boolean(item?.ownerAssetId))
    : allAssets;
  const referenceAssets = Array.isArray(context.referenceAssets) ? context.referenceAssets : allAssets;
  if (!entity) return {
    entityId: String(entityId), mode, entity: null, filesToDelete: [], sharedFilesToKeep: [],
    codeReferences: [], dataReferences: [], affectedStages: [], unresolvedDependencies: context.discoveryUnresolved || [],
    blockers: [context.discovery?.excludedTestingAssets?.includes(String(entityId))
      ? "Entity exists only as a local testing asset and is absent from the production catalog."
      : "Entity ID is not present in the supplied asset registry."],
    cycles: [], readOnly: true, discovery: context.discovery || null
  };

  const byId = new Map(assets.map((item) => [String(item?.id), item]));
  const included = new Set([String(entityId)]), visiting = new Set(), cycles = [];
  const unresolvedDependencies = [], blockers = [];
  function visit(id, trail = []) {
    if (visiting.has(id)) { cycles.push([...trail, id]); return; }
    if (included.has(id) && trail.length) return;
    const asset = byId.get(id);
    if (!asset) { unresolvedDependencies.push({ targetId: id, source: "dependency graph" }); return; }
    included.add(id); visiting.add(id);
    const report = buildAssetDependencyReport(assets, id);
    for (const dependency of report?.dependencies || []) {
      if (!dependency.resolved) { unresolvedDependencies.push({ ...dependency, ownerId: id }); continue; }
      if (dependency.kind === "asset" && dependency.targetId && dependency.ownership === "owned" && dependency.onDelete !== "retain") {
        if (visiting.has(dependency.targetId)) {
          cycles.push([...trail, id, dependency.targetId]);
        } else if (!included.has(dependency.targetId)) {
          // An owned child that is also referenced by another entity is no
          // longer exclusive to this owner. Preserve that child as a shared
          // asset and allow the owner itself to be deleted.
          const targetAsset = byId.get(String(dependency.targetId));
          const retainedConsumers = getAssetDependents(referenceAssets, dependency.targetId)
            .filter((dependent) => String(dependent.assetId) !== String(id));
          if (!retainedConsumers.length || targetAsset?.type === "audio") visit(dependency.targetId, [...trail, id]);
        }
      }
    }
    // ownerAssetId is the canonical ownership relationship. It is not
    // conditional on optional Atlas indexes, audio state, or archived status.
    for (const child of assets) {
      if (String(child?.ownerAssetId || "") !== id || !child?.id) continue;
      // Projectile-library records are reusable independent assets. Legacy
      // ownerAssetId values must never make a character deletion own them.
      if (["projectile", "plantProjectile", "monsterProjectile"].includes(child.type)) continue;
      const childId = String(child.id);
      if (visiting.has(childId)) {
        cycles.push([...trail, id, childId]);
      } else if (!included.has(childId)) {
        const retainedConsumers = getAssetDependents(referenceAssets, childId)
          .filter((dependent) => String(dependent.assetId) !== String(id));
        if (!retainedConsumers.length || child.type === "audio") visit(childId, [...trail, id]);
      }
    }
    visiting.delete(id);
  }
  visit(String(entityId));

  const deletionIds = new Set(included);
  const dependencyGraph = [], graphVisited = new Set(), graphActive = new Set();
  function inspectAllRelations(id, trail = []) {
    if (graphActive.has(id)) { cycles.push([...trail, id]); return; }
    if (graphVisited.has(id)) return;
    graphVisited.add(id); graphActive.add(id);
    const report = buildAssetDependencyReport(assets, id);
    for (const dependency of report?.dependencies || []) {
      dependencyGraph.push({ ownerId: id, ...dependency });
      if (!dependency.resolved) unresolvedDependencies.push({ ...dependency, ownerId: id });
      if (dependency.kind === "asset" && dependency.targetId && byId.has(String(dependency.targetId)) && !["projectile", "plantProjectile", "monsterProjectile"].includes(byId.get(String(dependency.targetId))?.type)) {
        if (graphActive.has(String(dependency.targetId))) cycles.push([...trail, id, String(dependency.targetId)]);
        else inspectAllRelations(String(dependency.targetId), [...trail, id]);
      }
    }
    graphActive.delete(id);
  }
  inspectAllRelations(String(entityId));
  const closureDependencies = dependencyGraph;
  const candidateFiles = [...new Set([
    ...[...included].flatMap((id) => assetOwnedPaths(byId.get(id))),
    ...closureDependencies.map((dependency) => dependency.path).filter(Boolean)
  ])];
  const retainedByPolicy = new Set(closureDependencies
    .filter((dependency) => dependency.ownership !== "owned" || dependency.onDelete === "retain")
    .map((dependency) => dependency.path).filter(Boolean));
  const sharedFilesToKeep = [], filesToDelete = [], historicalFilesToKeep = [];
  for (const assetId of included) {
    const asset = byId.get(assetId);
    for (const snapshot of asset?.versions || []) {
      if (context.keepHistoricalVersions !== false) {
        historicalFilesToKeep.push(...assetOwnedPaths({ ...snapshot, versions: [] }));
      }
    }
  }
  const historicalSet = new Set(historicalFilesToKeep);
  for (const path of candidateFiles) {
    const otherUse = referenceAssets.some((asset) => !deletionIds.has(String(asset?.id)) && assetPathStillUsed([asset], path));
    if (otherUse) sharedFilesToKeep.push({ path, reason: "referenced-by-retained-entity" });
    else if (retainedByPolicy.has(path)) sharedFilesToKeep.push({ path, reason: "dependency-policy-retain" });
    else if (historicalSet.has(path)) sharedFilesToKeep.push({ path, reason: "retained-for-version-restore" });
    else filesToDelete.push(path);
  }
  for (const path of [...new Set(historicalFilesToKeep)]) {
    if (!candidateFiles.includes(path)) sharedFilesToKeep.push({ path, reason: "retained-for-version-restore" });
  }

  const stageConfig = context.stageConfig || {};
  const closureEntities = [...included].map((id) => byId.get(id)).filter(Boolean);
  const stageEntries = [];
  for (const [stageId, stage] of Object.entries(stageConfig?.stages || {})) {
    if (stage?.farmerId && deletionIds.has(String(stage.farmerId))) stageEntries.push({ entityId: String(stage.farmerId), stageId, kind: "farmer", enabled: true });
    for (const field of ["plants", "monsters"]) for (const entry of Array.isArray(stage?.[field]) ? stage[field] : []) {
      if (deletionIds.has(String(entry?.id || ""))) { const referencedAsset = byId.get(String(entry.id)); stageEntries.push({ entityId: String(entry.id), stageId, kind: referencedAsset?.type || (field === "plants" ? "plant" : "monster"), enabled: entry.enabled !== false, entry }); }
    }
    for (const closureEntity of closureEntities) {
      if (closureEntity.type === "background" && stage?.background === closureEntity.path) stageEntries.push({ entityId: String(closureEntity.id), stageId, kind: "background", enabled: true });
    }
  }
  const explicitStageReferences = (context.stageReferences || []).filter((reference) => deletionIds.has(String(getReferenceId(reference) || reference?.entityId)));
  const referencePaths = [...new Set([...candidateFiles, ...[...included].flatMap((id) => (buildAssetDependencyReport(assets, id)?.dependencies || []).map((dependency) => dependency.path).filter(Boolean))])];
  const aliasesForEntity = (asset) => [...new Set([
    ...(Array.isArray(asset?.aliases) ? asset.aliases : []),
    ...(Array.isArray(asset?.legacyIds) ? asset.legacyIds : []),
    ...(Array.isArray(asset?.identity?.aliases) ? asset.identity.aliases : [])
  ].filter((value) => typeof value === "string" && value.trim()).map((value) => value.trim()))];
  const suppliedDataReferences = Object.entries(context.dataSources || {}).flatMap(([source, data]) =>
    closureEntities.flatMap((closureEntity) => findDataReferences(
      data, closureEntity.id, source, candidateFiles, aliasesForEntity(closureEntity)
    ))
  );
  const dataReferences = [...stageEntries, ...explicitStageReferences.map((reference) => ({ ...reference, source: reference.source || "provided-data-reference" })), ...suppliedDataReferences];
  const retainedDataFilePaths = new Set(suppliedDataReferences
    .filter((reference) =>
      ["path", "url", "src", "file", "image", "texture"].includes(reference?.field) &&
      candidateFiles.includes(reference?.value) &&
      reference?.ownerEntityId != null &&
      !deletionIds.has(String(reference.ownerEntityId))
    )
    .map((reference) => reference.value));
  for (const assetPath of retainedDataFilePaths) {
    const deleteIndex = filesToDelete.indexOf(assetPath);
    if (deleteIndex >= 0) filesToDelete.splice(deleteIndex, 1);
    if (!sharedFilesToKeep.some((file) => file.path === assetPath)) {
      sharedFilesToKeep.push({ path: assetPath, reason: "referenced-by-retained-data-record" });
    }
  }
  // Project discovery supplies AST-based references. Prefer that authoritative
  // result: the text fallback also scans comments and documentation examples,
  // which can mention an ID without creating a runtime dependency.
  const codeReferences = Array.isArray(context.codeReferences)
    ? context.codeReferences.filter((reference) => deletionIds.has(String(getReferenceId(reference) || reference?.entityId)))
    : closureEntities.flatMap((closureEntity) => findStaticCodeReferences(
      context.sourceFiles, closureEntity.id, assetOwnedPaths(closureEntity), aliasesForEntity(closureEntity)
    ));
  unresolvedDependencies.push(...codeReferences.filter((reference) => reference.unresolved));
  const stageReferences = dataReferences.filter((reference) => reference.stageId != null);
  const affectedStages = [...new Map(stageReferences.map((reference) => [String(reference.stageId), { stageId: reference.stageId, references: stageReferences.filter((item) => String(item.stageId) === String(reference.stageId)) }])).values()];
  unresolvedDependencies.push(...(context.discoveryUnresolved || []));
  const uniqueUnresolved = [...new Map(unresolvedDependencies.map((item) => [JSON.stringify([item.ownerId, item.targetId, item.relation, item.source, item.reason]), item])).values()];
  if (unresolvedDependencies.length) blockers.push("Some dependencies cannot be resolved; deletion safety is unproven.");
  if (cycles.length) blockers.push("A dependency cycle exists; ownership closure is ambiguous.");
  if (codeReferences.length) blockers.push("Static code references require review or cleanup before deletion.");
  const isAutomaticallyCleanableIndexReference = (reference) => {
    const source = String(reference?.source || "");
    const referencePath = String(reference?.path || "");
    if (/asset-manifest|asset-audit/.test(source)) {
      return candidateFiles.includes(reference?.record?.url) ||
        candidateFiles.includes(reference?.record?.path);
    }
    if (source === "game/data/studioAssetRegistry.json") {
      if (reference?.field === "ownerAssetId" &&
          ["projectile", "plantProjectile", "monsterProjectile"].includes(reference?.record?.type) &&
          deletionIds.has(String(reference?.value))) return true;
      const match = referencePath.match(/^\$\.assets\[(\d+)\]/);
      const registryAssets = context.dataSources?.[source]?.assets;
      const ownerId = match && Array.isArray(registryAssets)
        ? registryAssets[Number(match[1])]?.id
        : null;
      return ownerId != null && deletionIds.has(String(ownerId));
    }
    if (/studio-(?:plant|monster|background)-catalog|studio-test/.test(source)) {
      const match = referencePath.match(/^\$\.(plants|monsters|backgrounds)\[(\d+)\]/);
      const collection = match?.[1];
      const rowIndex = match ? Number(match[2]) : -1;
      const rowId = collection && rowIndex >= 0
        ? context.dataSources?.[source]?.[collection]?.[rowIndex]?.id
        : null;
      return rowId != null && deletionIds.has(String(rowId));
    }
    return false;
  };
  // Manifest/audit entries and the entity's own published catalog record are
  // maintained indexes, not live gameplay dependencies. The delete transaction
  // removes them atomically. References from stages, other catalog records, or
  // arbitrary data remain blockers in both lifecycle contexts.
  const isManagedStageReference = (reference) =>
    ["plant", "monster"].includes(reference?.kind) && reference?.stageId != null;
  const isRetainedSharedFileReference = (reference) =>
    ["path", "url", "src", "file", "image", "texture"].includes(reference?.field) &&
    sharedFilesToKeep.some((file) => file.path === reference?.value);
  const blockingDataReferences = dataReferences.filter((reference) =>
    !isAutomaticallyCleanableIndexReference(reference) &&
    !isManagedStageReference(reference) &&
    !isRetainedSharedFileReference(reference)
  );
  if (blockingDataReferences.length) blockers.push("Data or stage references must be resolved before deletion.");
  if (mode === "production-release" && (entity.status !== "published" || blockingDataReferences.length)) {
    blockers.push(entity.status !== "published" ? "Production deletion requires a published entity." : "Published stage/data references must be resolved before production deletion.");
  }
  const unknownOwnershipDependencies = closureDependencies.filter((dependency) => dependency.ownershipKnown === false);
  if (unknownOwnershipDependencies.length) blockers.push("Dependency ownership is unknown; deletion is blocked until ownership is confirmed.");
  const directDependents = [...included].flatMap((deletedId) =>
    (buildAssetDependencyReport(referenceAssets, String(deletedId))?.dependents || [])
      .filter((dependent) => !deletionIds.has(String(dependent.assetId)))
      .map((dependent) => ({ ...dependent, targetId: String(deletedId) }))
  );
  if (directDependents.length) blockers.push("Retained entities depend on this entity or one of its owned dependencies.");
  return {
    entityId: String(entityId), entity, mode, context: mode,
    entityIdsInDeletionClosure: [...included], candidateFiles, filesToDelete,
    sharedFilesToKeep, dependencies: closureDependencies,
    dependents: buildAssetDependencyReport(referenceAssets, String(entityId))?.dependents || [],
    codeReferences, dataReferences, affectedStages,
    blockingDataReferences,
    unresolvedDependencies: uniqueUnresolved, cycles: [...new Map(cycles.map((cycle) => [cycle.join("->"), cycle])).values()], blockers: [...new Set(blockers)],
    retainedHistoricalFiles: [...new Set(historicalFilesToKeep)],
    canDelete: blockers.length === 0, readOnly: true,
    discovery: context.discovery || null
  };
}

export function detachDeletedCharacterFromProjectiles(assets, deletedEntityIds = []) {
  const deletedIds = new Set([...deletedEntityIds].map(String));
  return (Array.isArray(assets) ? assets : []).map((asset) => {
    if (!["projectile", "plantProjectile", "monsterProjectile"].includes(asset?.type) ||
        !deletedIds.has(String(asset?.ownerAssetId || ""))) return asset;
    const detached = { ...asset };
    delete detached.ownerAssetId;
    return detached;
  });
}

export function planDeletion(entityId, context = {}) {
  if (!context.projectRoot && !context.approvedSnapshotRoot && !context.productionRoot) return planDeletionFromSnapshot(entityId, context);
  return import("./dependencyDiscovery.mjs").then(({ collectProjectDependencies }) =>
    collectProjectDependencies(entityId, context).then(async (collected) => {
      const plan = planDeletionFromSnapshot(entityId, {
      ...collected, ...context,
      assets: collected.assets,
      dataSources: collected.dataSources,
      sourceFiles: collected.sourceFiles,
      codeReferences: collected.codeReferences,
      identityAliases: collected.identityAliases || [],
      discoveryUnresolved: collected.discoveryUnresolved
      });
      if (!plan.entity) return plan;
      const fileFingerprints = {};
      const root = collected.projectRoot;
      for (const assetPath of plan.candidateFiles) {
        if (!safeAssetPath(assetPath)) {
          plan.unresolvedDependencies.push({ path: assetPath, source: "candidate-file", reason: "Unsafe asset path." });
          continue;
        }
        const absolute = path.resolve(root, "public", assetPath.slice(1));
        const publicRoot = path.resolve(root, "public") + path.sep;
        if (!absolute.startsWith(publicRoot)) {
          plan.unresolvedDependencies.push({ path: assetPath, source: "candidate-file", reason: "Asset path escapes the public root." });
          continue;
        }
        try {
          const bytes = await readFile(absolute);
          fileFingerprints[assetPath] = createHash("sha256").update(bytes).digest("hex");
        } catch (error) {
          if (error.code !== "ENOENT") throw error;
          // Missing owned files are already absent; retain the null fingerprint
          // so confirmation can detect if a file appears before the transaction.
          fileFingerprints[assetPath] = null;
        }
      }
      const sourceFingerprints = collected.sourceFingerprints || {};
      const snapshotFingerprint = createHash("sha256").update(JSON.stringify({
        entityId: String(entityId), mode: plan.mode,
        sourceFingerprints: Object.entries(sourceFingerprints).sort(([a], [b]) => a.localeCompare(b)),
        fileFingerprints: Object.entries(fileFingerprints).sort(([a], [b]) => a.localeCompare(b)),
        filesToDelete: plan.filesToDelete.slice().sort(), entityIdsInDeletionClosure: plan.entityIdsInDeletionClosure.slice().sort()
      })).digest("hex");
      if (plan.unresolvedDependencies.length && !plan.blockers.some((message) => message.includes("unresolved"))) {
        plan.blockers.push("Some source or asset files are unresolved; deletion safety is unproven.");
      }
      plan.canDelete = plan.blockers.length === 0;
      plan.discovery = {
        ...plan.discovery,
        sourceFingerprints,
        candidateFileFingerprints: fileFingerprints,
        snapshotFingerprint
      };
      return plan;
    })
  );
}

function linkedAssets(assets, asset) {
  const byId = new Map((assets || []).map((item) => [String(item?.id || ""), item]));
  const visited = new Set([String(asset?.id || "")]);
  const queue = [asset];
  const linked = [];
  while (queue.length) {
    const current = queue.shift();
    const ids = [
      ...(current?.rigProfile?.bones || []).map((bone) => bone?.part?.assetId),
      ...(current?.dependencies || []).map((dependency) => typeof dependency === "string" ? dependency : dependency?.id),
      ...(current?.combat?.projectile?.managed ? [current.combat.projectile.id] : [])
    ].filter(Boolean);
    for (const id of new Set(ids.map(String))) {
      if (visited.has(id)) continue;
      const dependency = byId.get(id);
      if (!dependency) throw Object.assign(new Error("Missing required Studio dependency: " + id), { status: 409 });
      visited.add(id);
      linked.push(dependency);
      queue.push(dependency);
    }
  }
  return linked;
}

export function getAssetReleasePaths(assets, asset) {
  return [...new Set([asset, ...linkedAssets(assets, asset)].flatMap((item) => [
    ...assetOwnedPaths(item), item?.combat?.projectile?.path
  ]).filter((value) => typeof value === "string" && safeAssetPath(value)))];
}

export const productionDeletionMessages = Object.freeze({
  dependentAssets: "\u0644\u0627 \u064a\u0645\u0643\u0646 \u062d\u0630\u0641 \u0627\u0644\u0623\u0635\u0644 \u0644\u0623\u0646 \u0623\u0635\u0648\u0644\u0627\u064b \u0623\u062e\u0631\u0649 \u062a\u0639\u062a\u0645\u062f \u0639\u0644\u064a\u0647: ",
  publishRequestOpen: "\u064a\u0648\u062c\u062f \u0637\u0644\u0628 \u0646\u0634\u0631 \u0645\u0641\u062a\u0648\u062d \u0644\u0647\u0630\u0627 \u0627\u0644\u0623\u0635\u0644. \u0627\u0646\u062a\u0638\u0631 \u0625\u063a\u0644\u0627\u0642\u0647 \u0642\u0628\u0644 \u0637\u0644\u0628 \u0627\u0644\u0625\u0632\u0627\u0644\u0629.",
  finalized: "\u0627\u0643\u062a\u0645\u0644\u062a \u0627\u0644\u0625\u0632\u0627\u0644\u0629 \u0628\u0639\u062f \u062f\u0645\u062c \u0637\u0644\u0628 PR.",
  requestAccepted: "\u0633\u064f\u062c\u0651\u0644 \u0637\u0644\u0628 \u0627\u0644\u0625\u0632\u0627\u0644\u0629\u061b \u064a\u0628\u0642\u0649 \u0627\u0644\u0623\u0635\u0644 \u0645\u0646\u0634\u0648\u0631\u0627\u064b \u062d\u062a\u0649 \u062f\u0645\u062c PR."
});

export function getAssetDependencyConflict(assets, assetId) {
  const dependents = getAssetDependents(assets, assetId);
  if (!dependents.length) return null;
  return Object.assign(new Error(productionDeletionMessages.dependentAssets + dependents.map((item) => item.assetName).join("\u060c ") + "."), { status: 409 });
}

export function createProductionAssetDeletionPlan({ registry, assetId, stageConfig }) {
  const assets = Array.isArray(registry?.assets) ? registry.assets : [];
  const asset = assets.find((item) => item.id === assetId);
  if (!asset) throw Object.assign(new Error("\u0644\u0645 \u064a\u062a\u0645 \u0627\u0644\u0639\u062b\u0648\u0631 \u0639\u0644\u0649 \u0627\u0644\u0623\u0635\u0644 \u0627\u0644\u0645\u0646\u0634\u0648\u0631."), { status: 404 });
  if (asset.status !== "published") throw Object.assign(new Error("\u0644\u0627 \u064a\u0645\u0643\u0646 \u0637\u0644\u0628 \u0625\u0632\u0627\u0644\u0629 \u0623\u0635\u0644 \u0642\u0628\u0644 \u0646\u0634\u0631\u0647 \u0641\u0639\u0644\u064a\u0627\u064b."), { status: 409 });

  const stageReferences = getStageAssetReferences(stageConfig, assetId);
  const backgroundReferences = asset.type === "background"
    ? Object.entries(stageConfig?.stages || {}).filter(([, stage]) => stage?.background === asset.path).map(([stageId]) => ({ kind: "background", stageId }))
    : [];
  stageReferences.push(...backgroundReferences);
  if (stageReferences.length) {
    const locations = stageReferences.map((item) => item.kind === "monster"
      ? `\u0627\u0644\u0645\u0631\u062d\u0644\u0629 ${item.stageId}\u060c \u0627\u0644\u0645\u0648\u062c\u0629 ${item.wave}` : `\u0627\u0644\u0645\u0631\u062d\u0644\u0629 ${item.stageId}`).join("\u061b ");
    throw Object.assign(new Error(`\u0644\u0627 \u064a\u0645\u0643\u0646 \u062d\u0630\u0641 \u0627\u0644\u0623\u0635\u0644 \u0644\u0623\u0646\u0647 \u0645\u0633\u062a\u062e\u062f\u0645 \u0641\u064a \u0625\u0639\u062f\u0627\u062f\u0627\u062a \u0627\u0644\u0645\u0631\u0627\u062d\u0644: ${locations}. \u0623\u0632\u0644 \u0645\u0631\u0627\u062c\u0639 \u0627\u0644\u0645\u0631\u062d\u0644\u0629 \u0623\u0648\u0644\u0627\u064b.`), { status: 409 });
  }

  const dependencyConflict = getAssetDependencyConflict(assets, assetId);
  if (dependencyConflict) throw dependencyConflict;

  const unifiedPlan = planDeletion(assetId, { assets, stageConfig, mode: "production-release", keepHistoricalVersions: false });
  const remainingAssets = assets.filter((item) => item.id !== assetId);
  const candidatePaths = unifiedPlan.candidateFiles;
  const removablePaths = unifiedPlan.filesToDelete;
  if (unifiedPlan.unresolvedDependencies.length || unifiedPlan.cycles.length || unifiedPlan.codeReferences.length) {
    throw Object.assign(new Error("Deletion plan has unresolved dependencies, cycles, or unreviewed code references."), { status: 409, plan: unifiedPlan });
  }
  return { ...unifiedPlan, asset, remainingAssets, candidatePaths, removablePaths };
}

export async function requestProductionAssetDeletion({ plan, baseBranch, beginRelease, removeReleaseFiles, finishRelease }) {
  const release = await beginRelease(plan.asset.id, baseBranch, plan.asset);
  if (release.completed) return { operation: "deleted", finalized: true, alreadyDeleted: true, releaseRequest: release.completed };
  await removeReleaseFiles(release.branch, plan);
  const releaseRequest = await finishRelease(release, plan, baseBranch);
  return { operation: "delete-requested", finalized: false, alreadyDeleted: false, releaseRequest };
}

export async function removeAssetManifestReferencesFromBranch({ assetPaths, branch, getDocument, putFile }) {
  const manifestPath = "web/public/assets/asset-manifest.json";
  const auditPath = "web/public/assets/asset-audit.json";
  const [manifestDocument, auditDocument] = await Promise.all([getDocument(manifestPath, branch), getDocument(auditPath, branch)]);
  if (!manifestDocument || !auditDocument) throw new Error("Production Manifest or Audit is unavailable; deletion PR was not completed.");
  const manifest = JSON.parse(manifestDocument.content);
  const removed = new Set(assetPaths);
  const entries = [...(Array.isArray(manifest.assets) ? manifest.assets : []), ...Object.values(manifest.groups || {}).flatMap((items) => Array.isArray(items) ? items : [])];
  const hasReferences = entries.some((item) =>
    removed.has(item?.url) ||
    removed.has(item?.atlasMetadataPath) || removed.has(item?.atlasAnimationMetadataPath) ||
    removed.has(item?.atlas?.jsonPath)
  );
  const updatedManifest = hasReferences ? removeManifestAssetReferences(manifest, assetPaths) : manifest;
  let changed = false;
  if (hasReferences) {
    const manifestContent = JSON.stringify(updatedManifest, null, 2) + "\n";
    if (manifestContent !== manifestDocument.content) {
      await putFile(manifestPath, Buffer.from(manifestContent), "studio: remove deleted asset references from manifest", branch, manifestDocument.sha);
      changed = true;
    }
  }
  const audit = synchronizeAssetAudit(JSON.parse(auditDocument.content), updatedManifest);
  const auditContent = JSON.stringify(audit, null, 2) + "\n";
  if (auditContent !== auditDocument.content) {
    await putFile(auditPath, Buffer.from(auditContent), "studio: reconcile asset audit after permanent deletion", branch, auditDocument.sha);
    changed = true;
  }
  return { changed };
}

function cleanManifestEntry(item, removed, removedIds = new Set()) {
  if (!item || typeof item !== "object") return item;
  if (removed.has(item.url) || [item.key, item.id, item.assetId].some((id) => id != null && removedIds.has(String(id)))) return null;
  const next = { ...item };
  if (removed.has(next.atlasMetadataPath)) delete next.atlasMetadataPath;
  if (removed.has(next.atlasAnimationMetadataPath)) delete next.atlasAnimationMetadataPath;
  if (next.atlas && typeof next.atlas === "object" && removed.has(next.atlas.jsonPath)) {
    next.atlas = { ...next.atlas };
    delete next.atlas.jsonPath;
  }
  return next;
}

function cleanManifestList(items, removed, removedIds) {
  return items.map((item) => cleanManifestEntry(item, removed, removedIds)).filter(Boolean);
}

export function removeManifestAssetReferences(manifest, assetPaths, assetIds = []) {
  const removed = new Set(assetPaths);
  const removedIds = new Set(assetIds.map(String));
  if (Array.isArray(manifest.assets)) {
    manifest.assets = cleanManifestList(manifest.assets, removed, removedIds);
  }
  if (manifest.groups && typeof manifest.groups === "object") {
    for (const [group, items] of Object.entries(manifest.groups)) {
      if (Array.isArray(items)) manifest.groups[group] = cleanManifestList(items, removed, removedIds);
    }
  }
  const all = manifestEntries(manifest);
  manifest.assetCount = all.length;
  manifest.totalBytes = all.reduce((total, item) => total + (Number(item?.bytes) || 0), 0);
  manifest.generatedAt = new Date().toISOString();
  return manifest;
}

export function synchronizeAssetAudit(audit, manifest, removedAssetIds = []) {
  const all = manifestEntries(manifest);
  const liveUrls = new Set(all.map((item) => item.url));
  const removedIds = new Set(removedAssetIds.map(String));
  audit.assetCount = all.length;
  audit.totalBytes = all.reduce((total, item) => total + (Number(item?.bytes) || 0), 0);
  const groupTotals = new Map();
  for (const item of all) {
    const name = item.group || "misc";
    const current = groupTotals.get(name) || { assetCount: 0, totalBytes: 0 };
    current.assetCount += 1;
    current.totalBytes += Number(item.bytes) || 0;
    groupTotals.set(name, current);
  }
  audit.groups = Object.fromEntries(groupTotals);
  audit.largeFiles = (audit.largeFiles || []).filter((item) => liveUrls.has(item.url) && ![item.key, item.id, item.assetId].some((id) => id != null && removedIds.has(String(id))));
  audit.spritesheets = (audit.spritesheets || []).filter((item) => liveUrls.has(item.url) && ![item.key, item.id, item.assetId].some((id) => id != null && removedIds.has(String(id))));
  audit.exactDuplicates = (audit.exactDuplicates || []).filter((item) =>
    ![item.key, item.id, item.assetId].some((id) => id != null && removedIds.has(String(id))) &&
    liveUrls.has("/assets/" + item.file) && liveUrls.has("/assets/" + item.identicalTo)
  );
  audit.generatedAt = manifest.generatedAt || new Date().toISOString();
  return audit;
}
