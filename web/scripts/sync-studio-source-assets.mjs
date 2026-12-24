import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assetOwnedPaths, removeManifestAssetReferences, synchronizeAssetAudit } from "../game/studio/assetDeletion.mjs";
import { safeAssetPath } from "../game/studio/assetReadiness.mjs";
import { mergeBattleGridLayouts } from "../game/studio/battleGridSync.mjs";
import { createStudioCatalogRecord } from "../game/studio/catalogRecords.mjs";
import { ensureStudioLibrarySortOrders, sortStudioAssetsByLibraryOrder } from "../game/studio/studioAssetOrdering.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(scriptDir, "..");
const repoRoot = path.resolve(webRoot, "..");
const localRegistryPath = path.join(webRoot, "game/data/studioAssetRegistry.json");
const localStageConfigPath = path.join(webRoot, "game/data/stageEncounterConfig.json");
const localBattleHudPath = path.join(webRoot, "game/data/battleHudLayouts.json");
const localBattleGridPath = path.join(webRoot, "game/data/battleGridLayouts.json");
const localBattleHudAssetsPath = path.join(webRoot, "public/assets/studio/battle-hud");
const sourceBranch = "studio/assets";

function git(args, cwd = repoRoot, allowFailure = false) {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], windowsHide: true }).trim();
  } catch (error) {
    if (allowFailure) return null;
    const detail = String(error.stderr || error.message || "").trim();
    throw new Error("Git " + args[0] + " failed: " + detail);
  }
}

function fingerprint(asset, includePlantTestProfile = true, includeSortOrder = true) {
  const identity = {
    id: asset?.id, type: asset?.type, sortOrder: includeSortOrder ? asset?.sortOrder : undefined, revision: asset?.revision || 1, path: asset?.path,
    filename: asset?.filename, rows: asset?.rows, columns: asset?.columns, frameCount: asset?.frameCount,
    spriteSheet: asset?.spriteSheet, animationProfile: asset?.animationProfile, rigProfile: asset?.rigProfile, cutoutRigProfile: asset?.cutoutRigProfile, fxProfile: asset?.fxProfile,
    combat: asset?.combat, monsterProfile: asset?.monsterProfile, unifiedCombatProfile: asset?.unifiedCombatProfile, singleImageProfile: asset?.singleImageProfile, flipX: asset?.flipX,
    effects: asset?.effects, effectAnchors: asset?.effectAnchors, atlasAudioAssets: asset?.atlasAudioAssets, atlasAudioCues: asset?.atlasAudioCues,
    plantTestProfile: includePlantTestProfile ? asset?.plantTestProfile : undefined, monsterStatusEffects: asset?.monsterStatusEffects,
    projectileImpactAnchor: asset?.projectileImpactAnchor, stateAnimations: asset?.stateAnimations, animationStates: asset?.animationStates
  };
  return identity;
}

function readJson(file, fallback) {
  if (!existsSync(file)) return fallback;
  return JSON.parse(readFileSync(file, "utf8"));
}

function collectClosure(registry, roots) {
  const byId = new Map((registry.assets || []).map((asset) => [asset.id, asset]));
  const included = new Map();
  function visit(asset) {
    if (included.has(asset.id)) return;
    if (asset.status === "archived") throw new Error("Dependency " + asset.id + " is archived.");
    included.set(asset.id, asset);
    const dependencyIds = [
      ...(asset.rigProfile?.bones || []).map((bone) => bone?.part?.assetId),
      ...(asset.dependencies || []).map((item) => typeof item === "string" ? item : item?.id),
      ...(asset.combat?.projectile?.managed ? [asset.combat.projectile.id] : []),
      ...(asset.unifiedCombatProfile?.attacks || [])
        .filter((attack) => attack?.means === "projectile")
        .map((attack) => attack?.projectile?.assetId),
      ...(asset.fxProfile?.profile?.projectileAttachment?.assetId ? [asset.fxProfile.profile.projectileAttachment.assetId] : []),
      ...Object.values(asset.atlasAudioAssets || {}).flatMap((ids) => Array.isArray(ids) ? ids : ids ? [ids] : []),
      ...Object.values(asset.monsterProductionProfile?.behavior?.events || asset.monsterBehavior?.events || {})
        .flatMap((event) => (event?.steps || []).filter((step) => step?.kind === "sound")
          .flatMap((step) => (step?.sounds || []).map((sound) => sound?.assetId)))
    ].filter(Boolean);
    for (const id of new Set(dependencyIds)) {
      const dependency = byId.get(String(id));
      if (!dependency) throw new Error("Missing local dependency " + id + " required by " + asset.id + ".");
      visit(dependency);
    }
  }
  for (const asset of roots) visit(asset);
  return [...included.values()];
}

function validateDeclaredPaths(asset) {
  const declared = [
    asset.path, asset.atlasMetadataPath, asset.atlas?.jsonPath, asset.audio?.path,
    ...Object.values(asset.monsterProductionProfile?.behavior?.events || asset.monsterBehavior?.events || {})
      .flatMap((event) => (event?.steps || []).filter((step) => step?.kind === "sound")
        .flatMap((step) => (step?.sounds || []).map((sound) => sound?.path))),
    asset.combat?.projectile?.path,
    ...(asset.unifiedCombatProfile?.clips?.file ? [asset.unifiedCombatProfile.clips.file] : []),
    ...(asset.unifiedCombatProfile?.attacks || []).map((attack) => attack?.clip?.file).filter(Boolean),
    ...(asset.unifiedCombatProfile?.attacks || []).map((attack) => attack?.projectile?.path),
    ...Object.values(asset.stateAnimations || {}).map((state) => state?.path),
    ...(Array.isArray(asset.animationStates) ? asset.animationStates.map((state) => state?.path) : [])
  ].filter((value) => value !== undefined && value !== null && value !== "");
  for (const assetPath of declared) {
    if (!safeAssetPath(assetPath)) throw new Error("Invalid declared asset path on " + asset.id + ": " + assetPath);
  }
}

function sync() {
  const rawLocalRegistry = readJson(localRegistryPath, { version: 1, assets: [], deletedAssetIds: [] });
  const localRegistry = { ...rawLocalRegistry, assets: sortStudioAssetsByLibraryOrder(ensureStudioLibrarySortOrders(rawLocalRegistry.assets || [])) };
  const roots = (localRegistry.assets || []).filter((asset) =>
    ["plant", "monster", "background"].includes(asset.type) && asset.status === "testing"
  );
  const localStageConfig = readJson(localStageConfigPath, null);
  if (!localStageConfig || localStageConfig.version !== 1 || !localStageConfig.stages || typeof localStageConfig.stages !== "object") {
    throw new Error("Local stageEncounterConfig.json is missing or invalid.");
  }
  const closure = collectClosure(localRegistry, roots);
  const selectedIds = new Set(roots.map((asset) => asset.id));
  const tempRoot = mkdtempSync(path.join(os.tmpdir(), "fvm-studio-source-"));
  const worktreePath = path.join(tempRoot, "checkout");
  const tempBranch = "studio-sync-tmp-" + process.pid + "-" + Date.now();
  let worktreeAdded = false;
  let branchCreated = false;

  try {
    git(["fetch", "origin"]);
    const remoteRef = git(["rev-parse", "--verify", "refs/remotes/origin/" + sourceBranch], repoRoot, true);
    if (!remoteRef) throw new Error("Remote branch origin/" + sourceBranch + " was not found.");
    git(["worktree", "add", "--track", "-b", tempBranch, worktreePath, "refs/remotes/origin/" + sourceBranch]);
    worktreeAdded = true;
    branchCreated = true;
    git(["pull", "--ff-only"], worktreePath);

    const branchStageConfigPath = path.join(worktreePath, "web/game/data/stageEncounterConfig.json");
    const branchStageConfig = readJson(branchStageConfigPath, null);
    const serializedStageConfig = JSON.stringify(localStageConfig, null, 2) + "\n";
    const stageConfigChanged = JSON.stringify(branchStageConfig) !== JSON.stringify(localStageConfig);
    if (stageConfigChanged) writeFileSync(branchStageConfigPath, serializedStageConfig, "utf8");

    const branchBattleGridPath = path.join(worktreePath, "web/game/data/battleGridLayouts.json");
    let battleGridChanged = false;
    if (existsSync(localBattleGridPath)) {
      const localBattleGrid = readJson(localBattleGridPath, null);
      const remoteBattleGrid = readJson(branchBattleGridPath, { version: 1, stages: {} });
      const baseBattleGridText = git(["show", "origin/main:web/game/data/battleGridLayouts.json"], repoRoot, true);
      const baseBattleGrid = baseBattleGridText ? JSON.parse(baseBattleGridText) : { version: 1, stages: {} };
      const mergedBattleGrid = mergeBattleGridLayouts({ base: baseBattleGrid, local: localBattleGrid, remote: remoteBattleGrid });
      const serializedBattleGrid = JSON.stringify(mergedBattleGrid, null, 2) + "\n";
      const previousBattleGrid = existsSync(branchBattleGridPath) ? readFileSync(branchBattleGridPath, "utf8") : null;
      if (previousBattleGrid !== serializedBattleGrid) {
        mkdirSync(path.dirname(branchBattleGridPath), { recursive: true });
        writeFileSync(branchBattleGridPath, serializedBattleGrid, "utf8");
        battleGridChanged = true;
      }
    }

    const branchBattleHudPath = path.join(worktreePath, "web/game/data/battleHudLayouts.json");
    let battleHudChanged = false;
    if (existsSync(localBattleHudPath)) {
      const localBattleHud = readFileSync(localBattleHudPath);
      const previousBattleHud = existsSync(branchBattleHudPath) ? readFileSync(branchBattleHudPath) : null;
      if (!previousBattleHud || !previousBattleHud.equals(localBattleHud)) {
        mkdirSync(path.dirname(branchBattleHudPath), { recursive: true });
        writeFileSync(branchBattleHudPath, localBattleHud);
        battleHudChanged = true;
      }
    }
    const branchBattleHudAssetsPath = path.join(worktreePath, "web/public/assets/studio/battle-hud");
    if (existsSync(localBattleHudAssetsPath)) {
      mkdirSync(path.dirname(branchBattleHudAssetsPath), { recursive: true });
      cpSync(localBattleHudAssetsPath, branchBattleHudAssetsPath, { recursive: true, force: true });
      battleHudChanged = true;
    }

    const branchRegistryPath = path.join(worktreePath, "web/game/data/studioAssetRegistry.json");
    const branchRegistry = readJson(branchRegistryPath, { version: 1, assets: [], deletedAssetIds: [] });
    const originalBranchAssets = JSON.stringify(Array.isArray(branchRegistry.assets) ? branchRegistry.assets : []);
    const originalTombstones = JSON.stringify(Array.isArray(branchRegistry.deletedAssetIds) ? branchRegistry.deletedAssetIds : []);
    branchRegistry.assets = Array.isArray(branchRegistry.assets) ? branchRegistry.assets : [];
    branchRegistry.deletedAssetIds = Array.isArray(branchRegistry.deletedAssetIds) ? branchRegistry.deletedAssetIds : [];
    const localTombstones = Array.isArray(localRegistry.deletedAssetIds) ? localRegistry.deletedAssetIds : [];
    const localDeletedIds = new Set(localTombstones.map((entry) => typeof entry === "string" ? entry : entry?.id).filter(Boolean));
    const removedBranchAssets = branchRegistry.assets.filter((asset) => localDeletedIds.has(asset.id));
    const deletedPaths = new Set(localTombstones.map((entry) => typeof entry === "string" ? null : entry?.path).filter(Boolean));
    for (const asset of removedBranchAssets) for (const assetPath of assetOwnedPaths(asset)) deletedPaths.add(assetPath);
    branchRegistry.assets = branchRegistry.assets.filter((asset) => !localDeletedIds.has(asset.id));
    const existingTombstones = new Set(branchRegistry.deletedAssetIds.map((entry) => typeof entry === "string" ? entry : entry?.id).filter(Boolean));
    for (const tombstone of localTombstones) {
      const id = typeof tombstone === "string" ? tombstone : tombstone?.id;
      if (!id || existingTombstones.has(id)) continue;
      branchRegistry.deletedAssetIds.push(tombstone);
      existingTombstones.add(id);
    }
    const tombstones = new Set(branchRegistry.deletedAssetIds.map((entry) => typeof entry === "string" ? entry : entry?.id).filter(Boolean));
    const copiedPaths = new Set();
    const registryById = new Map(branchRegistry.assets.map((asset) => [asset.id, asset]));
    let registryChanged = false;

    for (const asset of closure) {
      validateDeclaredPaths(asset);
      if (tombstones.has(asset.id)) throw new Error("Asset " + asset.id + " is tombstoned on " + sourceBranch + "; it cannot be reintroduced.");
      const existing = registryById.get(asset.id);
      const nextFingerprint = JSON.stringify(fingerprint(asset));
      if (existing) {
        const existingFingerprint = JSON.stringify(fingerprint(existing));
        const localRevision = Number(asset.revision || 1);
        const remoteRevision = Number(existing.revision || 1);
        if (existing.releaseRequest?.number && existing.releaseRequest.state !== "merged" && JSON.stringify(fingerprint(existing, true, false)) !== JSON.stringify(fingerprint(asset, true, false))) {
          throw new Error("Asset " + asset.id + " has an open release request on " + sourceBranch + "; resolve it before syncing another revision.");
        }
        const contentFingerprintChanged = JSON.stringify(fingerprint(existing, false, false)) !== JSON.stringify(fingerprint(asset, false, false));
        if (contentFingerprintChanged && localRevision <= remoteRevision) {
          throw new Error("Asset " + asset.id + " differs from " + sourceBranch + " without a higher local revision. Resolve this conflict manually.");
        }
        const nonOrderFingerprintChanged = JSON.stringify(fingerprint(existing, true, false)) !== JSON.stringify(fingerprint(asset, true, false));
        const hasOpenReleaseRequest = existing.releaseRequest?.number && existing.releaseRequest.state !== "merged";
        if (nonOrderFingerprintChanged || (existingFingerprint !== nextFingerprint && !hasOpenReleaseRequest) || (selectedIds.has(asset.id) && existing.status !== "published" && existing.status !== "approved")) {
          const updated = {
            ...asset,
            ...(selectedIds.has(asset.id) ? { status: "testing", releaseRequest: null } : {})
          };
          const index = branchRegistry.assets.findIndex((item) => item.id === asset.id);
          branchRegistry.assets[index] = updated;
          registryById.set(asset.id, updated);
          registryChanged = true;
        }
      } else {
        const imported = { ...asset, ...(selectedIds.has(asset.id) ? { status: "testing", releaseRequest: null } : {}) };
        branchRegistry.assets.push(imported);
        registryById.set(asset.id, imported);
        registryChanged = true;
      }

      for (const assetPath of assetOwnedPaths(asset)) {
        if (!safeAssetPath(assetPath)) throw new Error("Unsafe asset path: " + assetPath);
        copiedPaths.add(assetPath);
      }
    }

    // Compare raw source records first; normalize library order only after conflict checks.
    // sortOrder is presentation metadata, not an asset-content revision.
    branchRegistry.assets = sortStudioAssetsByLibraryOrder(ensureStudioLibrarySortOrders(branchRegistry.assets));
    registryChanged = JSON.stringify(branchRegistry.assets) !== originalBranchAssets || JSON.stringify(branchRegistry.deletedAssetIds) !== originalTombstones;

    const sourcePublic = path.resolve(webRoot, "public");
    const targetPublic = path.resolve(worktreePath, "web/public");
    for (const assetPath of copiedPaths) {
      const relative = assetPath.replace(/^\/+/, "");
      const source = path.resolve(sourcePublic, relative);
      const destination = path.resolve(targetPublic, relative);
      if (!source.startsWith(sourcePublic + path.sep) || !destination.startsWith(targetPublic + path.sep)) {
        throw new Error("Asset path escapes the public assets directory: " + assetPath);
      }
      if (!existsSync(source) || !statSync(source).isFile()) throw new Error("Required local asset file is missing: " + assetPath);
      mkdirSync(path.dirname(destination), { recursive: true });
      if (existsSync(destination)) {
        if (!readFileSync(source).equals(readFileSync(destination))) throw new Error("Immutable asset path already exists with different bytes on " + sourceBranch + ": " + assetPath);
      } else {
        copyFileSync(source, destination);
      }
    }

    const catalogDefinitions = {
      plant: { path: "web/public/assets/studio-plant-catalog.json", key: "plants" },
      monster: { path: "web/public/assets/studio-monster-catalog.json", key: "monsters" },
      background: { path: "web/public/assets/studio-background-catalog.json", key: "backgrounds" }
    };
    const catalogChangedPaths = new Set();
    for (const asset of roots) {
      const definition = catalogDefinitions[asset.type];
      const catalogPath = path.join(worktreePath, definition.path);
      const catalog = readJson(catalogPath, { version: 1, [definition.key]: [] });
      const rawCollection = Array.isArray(catalog[definition.key]) ? catalog[definition.key] : [];
      const collection = ensureStudioLibrarySortOrders(rawCollection.map((item, index) => {
        const sourceAsset = branchRegistry.assets.find((entry) => entry.id === item.id);
        return { ...item, type: asset.type, sortOrder: sourceAsset?.sortOrder ?? item.sortOrder ?? index + 1 };
      })).map((item) => { const catalogRecord = { ...item }; delete catalogRecord.type; return catalogRecord; });
      const previous = collection.find((item) => item.id === asset.id);
      const pathConflict = collection.find((item) => item.id !== asset.id && item.path === asset.path);
      if (pathConflict) throw new Error("Asset path " + asset.path + " is already owned by " + pathConflict.id + " in " + definition.path + ".");
      const syncedAsset = branchRegistry.assets.find((entry) => entry.id === asset.id) || asset;
      const record = createStudioCatalogRecord(syncedAsset, closure, syncedAsset.updatedAt || previous?.publishedAt || new Date().toISOString());
      const nextCollection = [...collection.filter((item) => item.id !== asset.id), record].sort((left, right) => Number(left.sortOrder || 0) - Number(right.sortOrder || 0));
      if (JSON.stringify(collection) !== JSON.stringify(nextCollection) || catalog.version !== 1) {
        catalog[definition.key] = nextCollection;
        catalog.version = 1;
        writeFileSync(catalogPath, JSON.stringify(catalog, null, 2) + "\n", "utf8");
        catalogChangedPaths.add(definition.path);
      }
    }

    if (localDeletedIds.size) {
      for (const definition of Object.values(catalogDefinitions)) {
        const catalogPath = path.join(worktreePath, definition.path);
        const catalog = readJson(catalogPath, { version: 1, [definition.key]: [] });
        const collection = Array.isArray(catalog[definition.key]) ? catalog[definition.key] : [];
        const filtered = collection.filter((item) => !localDeletedIds.has(item.id));
        if (filtered.length !== collection.length) {
          catalog[definition.key] = filtered;
          writeFileSync(catalogPath, JSON.stringify(catalog, null, 2) + "\n", "utf8");
          catalogChangedPaths.add(definition.path);
        }
      }
    }

    const retainedPaths = new Set();
    for (const asset of branchRegistry.assets) for (const assetPath of assetOwnedPaths(asset)) retainedPaths.add(assetPath);
    for (const asset of closure) for (const assetPath of assetOwnedPaths(asset)) retainedPaths.add(assetPath);
    const deletedFilePaths = [];
    for (const assetPath of deletedPaths) {
      if (!safeAssetPath(assetPath)) throw new Error("Unsafe deleted asset path: " + assetPath);
      const normalizedPath = assetPath.replace(/\/+$/, "");
      if (retainedPaths.has(assetPath) || [...retainedPaths].some((retainedPath) => retainedPath.startsWith(normalizedPath + "/"))) continue;
      const relative = assetPath.replace(/^\/+/, "");
      const destination = path.resolve(targetPublic, relative);
      if (!destination.startsWith(targetPublic + path.sep)) throw new Error("Deleted asset path escapes the public assets directory: " + assetPath);
      if (existsSync(destination)) {
        rmSync(destination, { recursive: true, force: true });
        deletedFilePaths.push("web/public/" + relative);
      }
    }

    const manifestPath = path.join(worktreePath, "web/public/assets/asset-manifest.json");
    const auditPath = path.join(worktreePath, "web/public/assets/asset-audit.json");
    let manifestChanged = false;
    let auditChanged = false;
    if (existsSync(manifestPath) && localDeletedIds.size) {
      const manifest = readJson(manifestPath, {});
      const originalGeneratedAt = manifest.generatedAt;
      const originalManifest = JSON.stringify(manifest);
      const cleanedManifest = removeManifestAssetReferences(manifest, [...deletedPaths], [...localDeletedIds]);
      const manifestWithoutTimestamp = { ...cleanedManifest, generatedAt: originalGeneratedAt };
      manifestChanged = JSON.stringify(manifestWithoutTimestamp) !== originalManifest;
      if (manifestChanged) writeFileSync(manifestPath, JSON.stringify(cleanedManifest, null, 2) + "\n", "utf8");
      if (manifestChanged && existsSync(auditPath)) {
        const audit = readJson(auditPath, {});
        const originalAuditGeneratedAt = audit.generatedAt;
        const originalAudit = JSON.stringify(audit);
        const cleanedAudit = synchronizeAssetAudit(audit, cleanedManifest, [...localDeletedIds]);
        const auditWithoutTimestamp = { ...cleanedAudit, generatedAt: originalAuditGeneratedAt };
        auditChanged = JSON.stringify(auditWithoutTimestamp) !== originalAudit;
        if (auditChanged) writeFileSync(auditPath, JSON.stringify(cleanedAudit, null, 2) + "\n", "utf8");
      }
    }

    if (registryChanged) {
      writeFileSync(branchRegistryPath, JSON.stringify(branchRegistry, null, 2) + "\n", "utf8");
    }
    const pathsToStage = [
      ...(stageConfigChanged ? ["web/game/data/stageEncounterConfig.json"] : []),
      ...(battleHudChanged ? ["web/game/data/battleHudLayouts.json", "web/public/assets/studio/battle-hud"] : []),
      ...(battleGridChanged ? ["web/game/data/battleGridLayouts.json"] : []),
      ...(registryChanged ? ["web/game/data/studioAssetRegistry.json"] : []),
      ...(manifestChanged ? ["web/public/assets/asset-manifest.json"] : []),
      ...(auditChanged ? ["web/public/assets/asset-audit.json"] : []),
      ...[...catalogChangedPaths],
      ...[...copiedPaths].map((assetPath) => "web/public/" + assetPath.replace(/^\/+/, ""))
    ];
    if (pathsToStage.length || deletedFilePaths.length) git(["add", "-A", "--", ...pathsToStage, ...deletedFilePaths], worktreePath);
    const staged = git(["status", "--porcelain"], worktreePath);
    if (!staged) {
      process.stdout.write("All tested assets, catalogs, dependencies, and stage configuration are already present on " + sourceBranch + ".\n");
      return;
    }

    git(["commit", "-m", "studio: sync tested assets and stage config to source branch"], worktreePath);
    git(["push", "origin", "HEAD:refs/heads/" + sourceBranch], worktreePath);
    process.stdout.write("Synced " + roots.length + " tested game asset(s), " + closure.length + " total asset record(s), " + copiedPaths.size + " file path(s), " + catalogChangedPaths.size + " catalog(s), and " + (stageConfigChanged ? "stage configuration" : "unchanged stage configuration") + ", " + (battleHudChanged ? "Battle HUD draft and images" : "unchanged Battle HUD draft") + ", " + (battleGridChanged ? "battle grid layout" : "unchanged battle grid layout") + " to origin/" + sourceBranch + ".\n");
  } finally {
    if (worktreeAdded) git(["worktree", "remove", "--force", worktreePath], repoRoot, true);
    if (branchCreated) git(["branch", "-D", tempBranch], repoRoot, true);
    rmSync(tempRoot, { recursive: true, force: true });
  }
}

sync();
