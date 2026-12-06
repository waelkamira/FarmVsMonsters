import Phaser from "phaser";
import BattleScene from "../scenes/BattleScene.js";
import PauseScene from "../scenes/PauseScene.js";
import { isValidStandaloneResourceId, replaceResourcePaths } from "./standalonePreviewResources.mjs";

const MAX_RESOURCE_BYTES = 3 * 1024 * 1024;
const MAX_TOTAL_BYTES = 3 * 1024 * 1024;
const ALLOWED_RUNTIME_MIME_TYPES = new Set(["image/png","image/jpeg","image/webp","image/gif","audio/mpeg","audio/wav","audio/ogg","audio/mp4","application/json"]);
let activeGame = null;
let restoreXhrOpen = null;
let objectUrls = [];

function dataUrlToBlob(dataUrl) {
  const match = /^data:([a-z0-9.+-]+\/[a-z0-9.+-]+);base64,([a-z0-9+/=]+)$/i.exec(String(dataUrl || ""));
  if (!match || !ALLOWED_RUNTIME_MIME_TYPES.has(match[1].toLowerCase())) throw new Error("Standalone preview resource MIME type is not allowed.");
  const binary = atob(match[2]);
  if (binary.length > MAX_RESOURCE_BYTES) throw new Error("A standalone preview resource exceeds 3 MB.");
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], { type: match[1] });
}

function createObjectUrl(blob) {
  const url = URL.createObjectURL(blob);
  objectUrls.push(url);
  return url;
}

function installRequestMap(urlMap) {
  if (restoreXhrOpen) return;
  const originalOpen = XMLHttpRequest.prototype.open;
  restoreXhrOpen = () => { XMLHttpRequest.prototype.open = originalOpen; restoreXhrOpen = null; };
  XMLHttpRequest.prototype.open = function (...args) {
    try {
      const requested = new URL(String(args[1]), window.location.href);
      const replacement = urlMap.get(requested.pathname + requested.search);
      if (replacement) args[1] = replacement;
    } catch {}
    return originalOpen.apply(this, args);
  };
}


function preparePreview(payload) {
  const firstOwnedUrl = objectUrls.length;
  try {
    if (!payload || payload.version !== 1 || !payload.asset || !["plant", "monster"].includes(payload.asset.type)) {
      throw new Error("Standalone preview requires a version 1 plant or monster asset.");
    }
    if (!Array.isArray(payload.runtimeResources) || payload.runtimeResources.length === 0) {
      throw new Error("Standalone preview requires the package resource bytes.");
    }

    let totalBytes = 0;
    const urlMap = new Map();
    const replacements = new Map();
    const resourcePaths = {};
    const resourcesById = new Map();

    for (const resource of payload.runtimeResources) {
      if (!resource || !isValidStandaloneResourceId(resource.id) || resourcesById.has(resource.id)) {
        throw new Error("Standalone preview contains an invalid or duplicate resource ID.");
      }
      const blob = dataUrlToBlob(resource.dataUrl);
      totalBytes += blob.size;
      if (totalBytes > MAX_TOTAL_BYTES) throw new Error("Standalone preview resources exceed the 3 MB total limit.");
      const blobUrl = createObjectUrl(blob);
      const routePath = "/api/studio/assets?preview=standalone&resource=" + encodeURIComponent(resource.id);
      urlMap.set(routePath, blobUrl);
      replacements.set("memory://" + resource.id, routePath);
      if (resource.path) replacements.set(resource.path, routePath);
      resourcePaths[resource.id] = routePath;
      resourcesById.set(resource.id, { ...resource, routePath });
    }

    const asset = replaceResourcePaths(payload.asset, replacements);
    if (Array.isArray(payload.asset.universalPackage?.manifest?.resources)) {
      asset.universalPackage.manifest.resources = payload.asset.universalPackage.manifest.resources;
    }
    const primaryId = asset.universalPackage?.manifest?.assets?.[0]?.previewResourceId;
    const primary = resourcesById.get(primaryId) || [...resourcesById.values()].find((resource) => /^image\//i.test(resource.dataUrl?.slice(5, resource.dataUrl.indexOf(";")) || ""));
    if (!primary) throw new Error("Standalone preview package has no primary image resource.");
    asset.path = primary.routePath;
    asset.previewUrl = primary.routePath;
    asset.universalPackage = {
      ...asset.universalPackage,
      resourcePaths
    };

    const plantCatalog = { plants: payload.asset.type === "plant" ? [asset] : [] };
    const monsterCatalog = { monsters: payload.asset.type === "monster" ? [asset] : [] };
    const stageConfig = { localPlaytest: true, stages: {} };
    urlMap.set("/api/studio/assets?catalog=testing", createObjectUrl(new Blob([JSON.stringify(plantCatalog)], { type: "application/json" })));
    urlMap.set("/api/studio/assets?catalog=testing-monsters", createObjectUrl(new Blob([JSON.stringify(monsterCatalog)], { type: "application/json" })));
    urlMap.set("/api/studio/stage-encounters", createObjectUrl(new Blob([JSON.stringify(stageConfig)], { type: "application/json" })));

    return { asset, urlMap, totalBytes, resourceCount: resourcesById.size };
  } catch (error) {
    for (const url of objectUrls.splice(firstOwnedUrl)) URL.revokeObjectURL(url);
    throw error;
  }
}

function setPlaytestLocation(asset, sessionId) {
  const url = new URL(window.location.href);
  url.searchParams.set("studioPlaytest", "1");
  url.searchParams.set("studioTestType", asset.type);
  url.searchParams.set("studioTestId", asset.id);
  url.searchParams.set("studioTestSession", sessionId);
  url.searchParams.delete("cutoutReview");
  window.history.replaceState(null, "", url.pathname + url.search + url.hash);
}

function startGame() {
  const host = document.getElementById("game");
  if (!host) throw new Error("Standalone preview game container is missing.");
  activeGame?.destroy(true);
  activeGame = new Phaser.Game({
    type: Phaser.AUTO,
    parent: host,
    width: 1120,
    height: 680,
    resolution: Math.max(1, Math.min(2, window.devicePixelRatio || 1)),
    backgroundColor: "#a8c978",
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    render: { antialias: true, pixelArt: false },
    scene: [BattleScene, PauseScene]
  });
  window.__FVM_STANDALONE_GAME__ = activeGame;
}

function destroy() {
  activeGame?.destroy(true);
  activeGame = null;
  if (restoreXhrOpen) restoreXhrOpen();
  for (const url of objectUrls) URL.revokeObjectURL(url);
  objectUrls = [];
  delete window.__FVM_STANDALONE_PREVIEW__;
  delete window.__FVM_STANDALONE_GAME__;
  document.getElementById("game")?.replaceChildren();
}

function load(payload) {
  const sessionId = String(payload.sessionId || new URLSearchParams(window.location.search).get("previewSession") || "");
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(sessionId)) throw new Error("Standalone preview session ID is invalid.");
  destroy();
  const prepared = preparePreview(payload);
  installRequestMap(prepared.urlMap);
  window.__FVM_STANDALONE_PREVIEW__ = {
    version: 1,
    asset: prepared.asset,
    assetId: prepared.asset.id,
    entityType: prepared.asset.type,
    sessionId,
    resourceCount: prepared.resourceCount,
    totalBytes: prepared.totalBytes
  };
  setPlaytestLocation(prepared.asset, sessionId);
  startGame();
  const status = document.getElementById("preview-status");
  if (status) status.textContent = "BattleScene starting · " + prepared.asset.name + " · " + prepared.resourceCount + " resources";
  return { success: true, assetId: prepared.asset.id, resourceCount: prepared.resourceCount };
}

function command(commandName) {
  const scene = activeGame?.scene?.getScene?.("BattleScene");
  if (!scene?.scene?.isActive?.()) return false;
  if (scene.studioTestType === "plant") return scene.handleStudioPlantTestCommand?.(commandName) === true;
  if (scene.studioTestType === "monster" && typeof scene.handleMonsterTestCommand === "function") {
    scene.handleMonsterTestCommand({
      source: window.parent,
      origin: window.location.origin,
      data: {
        type: "farm-studio-test-command",
        entityType: "monster",
        assetId: scene.studioTestId,
        sessionId: scene.studioTestSessionId,
        command: commandName
      }
    });
    return true;
  }
  return false;
}

window.FVMStandalonePreview = Object.freeze({ load, destroy, command });

function updateStartupStatus(event) {
  const data = event.detail;
  const active = window.__FVM_STANDALONE_PREVIEW__;
  if (!data || !active || data.assetId !== active.assetId || data.sessionId !== active.sessionId) return;
  const status = document.getElementById("preview-status");
  if (!status) return;
  if (data.type === "farm-studio-test-ready") {
    status.textContent = "BattleScene ready · " + active.assetId;
  } else if (data.type === "farm-studio-test-error") {
    status.textContent = "BattleScene failed · " + (data.code || "STUDIO_TEST_START_FAILED") + " · " + (data.message || "Requested character could not be created.");
  } else if (data.type === "farm-studio-test-diagnostic") {
    status.textContent = "BattleScene notice · " + (data.message || "A requested animation is unsupported.");
  }
}

for (const type of ["farm-studio-test-ready", "farm-studio-test-error", "farm-studio-test-diagnostic"]) {
  window.addEventListener(type, updateStartupStatus);
}

const expectedSession = new URLSearchParams(window.location.search).get("previewSession") || "";
window.addEventListener("message", (event) => {
  if (event.source !== window.parent || event.origin !== window.location.origin) return;
  const data = event.data;
  if (!data || data.type !== "fvm-standalone-preview-load" || !data.payload) return;
  if (!expectedSession || data.sessionId !== expectedSession) return;
  try {
    load({ ...data.payload, sessionId: data.sessionId });
  } catch (error) {
    const status = document.getElementById("preview-status");
    const message = {
      type: "farm-studio-test-error",
      assetId: data.payload.asset?.id || "",
      sessionId: data.sessionId,
      entityType: data.payload.asset?.type || "plant",
      code: "STANDALONE_PREVIEW_LOAD_FAILED",
      message: error?.message || "Standalone preview could not be started.",
      detail: {}
    };
    if (status) status.textContent = "BattleScene failed · " + message.code + " · " + message.message;
    window.dispatchEvent(new CustomEvent(message.type, { detail: message }));
    window.parent.postMessage(message, window.location.origin);
  }
});

window.addEventListener("message", (event) => {
  if (event.source !== window && event.source !== window.parent) return;
  if (event.data?.type !== "farm-studio-test-event") return;
  const log = document.getElementById("preview-events");
  if (!log) return;
  const item = document.createElement("li");
  item.textContent = event.data.event + (event.data.detail ? " · " + JSON.stringify(event.data.detail) : "");
  log.prepend(item);
  while (log.children.length > 20) log.lastElementChild.remove();
});
