const sharedResourcesByGame = new WeakMap();

function resourceIdFor(entry) {
  // Phaser image, SVG, and spritesheet assets all occupy the same texture
  // cache namespace. Only audio has an independent cache namespace.
  return (entry.type === "audio" ? "audio:" : "texture:") + entry.key;
}

function resolveAssetUrl(entry, basePath) {
  const url = String(entry.url || "");
  // Preserve absolute and protocol-relative URLs; only manifest-relative paths
  // should be resolved against the configured asset base path.
  if (url.startsWith("/") || /^[a-z][a-z\d+.-]*:/i.test(url)) return url;
  return basePath + url;
}

function resourceSignature(entry, basePath) {
  return JSON.stringify({
    type: entry.type || "image",
    url: resolveAssetUrl(entry, basePath),
    frameConfig: entry.type === "spritesheet" ? entry.frameConfig : null
  });
}

function validateAssetGroup(groupName, entries) {
  if (!Array.isArray(entries)) throw new Error(`Invalid asset group "${groupName}": expected an array`);
  const seen = new Set();
  for (const [index, entry] of entries.entries()) {
    const label = `asset ${index + 1} in group "${groupName}"`;
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw new Error(`Invalid ${label}: expected an object`);
    }
    if (typeof entry.key !== "string" || !entry.key.trim()) {
      throw new Error(`Invalid ${label}: key must be a non-empty string`);
    }
    if (typeof entry.url !== "string" || !entry.url.trim()) {
      throw new Error(`Invalid ${label} "${entry.key}": url must be a non-empty string`);
    }
    const type = entry.type || "image";
    if (!["image", "svg", "audio", "spritesheet"].includes(type)) {
      throw new Error(`Invalid ${label} "${entry.key}": unsupported type "${type}"`);
    }
    if (type === "spritesheet") {
      const width = entry.frameConfig?.frameWidth;
      const height = entry.frameConfig?.frameHeight;
      if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
        throw new Error(`Invalid spritesheet "${entry.key}": frameWidth and frameHeight must be positive numbers`);
      }
    }
    const resourceId = resourceIdFor({ ...entry, type });
    if (seen.has(resourceId)) throw new Error(`Duplicate asset key "${entry.key}" in group "${groupName}"`);
    seen.add(resourceId);
  }
  return entries;
}

function getSharedResourceState(scene) {
  const owner = scene.game || scene.textures;
  let state = sharedResourcesByGame.get(owner);
  if (!state) {
    state = { resources: new Map(), loadQueue: Promise.resolve() };
    sharedResourcesByGame.set(owner, state);
  }
  return state;
}

/**
 * Phaser 3 asset lifecycle manager.
 *
 * Existing scene preload calls remain fully compatible. observeLoader() can
 * track those legacy loads, while loadGroup()/releaseGroup() provide safe,
 * reference-counted loading for assets migrated to the manifest.
 */
export class PhaserAssetManager {
  constructor(scene, options = {}) {
    if (!scene?.load || !scene?.textures) {
      throw new TypeError("PhaserAssetManager requires a Phaser Scene");
    }

    this.scene = scene;
    const configuredBasePath = String(options.basePath || "/assets/");
    this.basePath = configuredBasePath.endsWith("/") ? configuredBasePath : `${configuredBasePath}/`;
    this.manifest = options.manifest || null;
    this.metrics = {
      requested: 0,
      loaded: 0,
      failed: 0,
      progress: 0,
      loadedKeys: [],
      failedKeys: [],
      startedAt: null,
      completedAt: null
    };
    this.groups = new Map();
    this.sharedState = getSharedResourceState(scene);
    this.sharedResources = this.sharedState.resources;
    this.localResources = new Map();
    this.listeners = [];
    this.activeLoadAbort = null;
    this.destroyed = false;
    this.observeLoader();
  }

  observeLoader() {
    const loader = this.scene.load;
    if (this.observing || !loader?.on) return;
    this.observing = true;
    this.metrics.startedAt = Date.now();

    const onProgress = (value) => {
      this.metrics.progress = Math.max(0, Math.min(1, Number(value) || 0));
    };
    const onFileComplete = (key) => {
      this.metrics.loaded += 1;
      if (key && !this.metrics.loadedKeys.includes(key)) this.metrics.loadedKeys.push(key);
    };
    const onLoadError = (file) => {
      this.metrics.failed += 1;
      const key = file?.key || file?.src || "unknown";
      if (!this.metrics.failedKeys.includes(key)) this.metrics.failedKeys.push(key);
    };
    const onComplete = () => {
      this.metrics.progress = 1;
      this.metrics.completedAt = Date.now();
    };

    loader.on("progress", onProgress);
    loader.on("filecomplete", onFileComplete);
    loader.on("loaderror", onLoadError);
    loader.on("complete", onComplete);
    this.listeners.push(
      ["progress", onProgress],
      ["filecomplete", onFileComplete],
      ["loaderror", onLoadError],
      ["complete", onComplete]
    );
  }

  async loadManifest(manifestOrUrl = "/assets/asset-manifest.json") {
    if (manifestOrUrl && typeof manifestOrUrl === "object") {
      this.manifest = manifestOrUrl;
      return this.manifest;
    }
    if (typeof fetch !== "function") throw new Error("Fetch is unavailable; pass a manifest object instead");
    const response = await fetch(manifestOrUrl, { cache: "force-cache" });
    if (!response.ok) throw new Error(`Asset manifest request failed: ${response.status}`);
    this.manifest = await response.json();
    return this.manifest;
  }

  getGroup(groupName) {
    const groups = this.manifest?.groups;
    const entries = groups?.[groupName];
    if (!Array.isArray(entries)) throw new Error(`Unknown asset group: ${groupName}`);
    return entries;
  }

  hasAsset(key, type = "image") {
    if (type === "audio") return this.scene.cache?.audio?.exists?.(key) === true;
    return this.scene.textures.exists(key);
  }

  enqueueLoad(task) {
    // All managers attached to the same Phaser Game share one queue. This
    // prevents two scenes from racing to load (and then both claiming) a key.
    const next = this.sharedState.loadQueue.then(task, task);
    this.sharedState.loadQueue = next.catch(() => {});
    return next;
  }

  waitForLoaderIdle(loader) {
    if (!loader.isLoading()) return Promise.resolve();
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (error) => {
        if (settled) return;
        settled = true;
        loader.off("complete", onComplete);
        if (this.activeLoadAbort === abort) this.activeLoadAbort = null;
        error ? reject(error) : resolve();
      };
      const onComplete = () => finish();
      const abort = (error) => finish(error);
      this.activeLoadAbort = abort;
      loader.once("complete", onComplete);
    });
  }

  loadPendingAssets(loader, groupName, pending) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const errors = [];
      const finish = (error) => {
        if (settled) return;
        settled = true;
        loader.off("complete", onComplete);
        loader.off("loaderror", onError);
        error ? reject(error) : resolve();
      };
      const onComplete = () => {
        if (errors.length) {
          const failedKeys = [...new Set(errors)];
          const error = new Error(
            `Failed to load ${failedKeys.length} asset(s) in group "${groupName}": ${failedKeys.join(", ")}`
          );
          error.failedKeys = failedKeys;
          finish(error);
        } else finish();
      };
      const onError = (file) => {
        errors.push(file?.key || file?.src || "unknown");
      };

      loader.once("complete", onComplete);
      loader.on("loaderror", onError);
      try {
        for (const entry of pending) this.queueEntry(loader, entry);
        loader.start();
      } catch (error) {
        finish(error);
      }
    });
  }

  rollbackPendingAssets(entries) {
    for (const entry of entries) {
      const resourceId = resourceIdFor(entry);
      const shared = this.sharedResources.get(resourceId);
      if (shared?.references > 0 || !this.hasAsset(entry.key, entry.type)) continue;

      if (entry.type === "audio") {
        this.scene.cache?.audio?.remove?.(entry.key);
      } else if (this.scene.textures.exists(entry.key)) {
        this.scene.textures.remove(entry.key);
      }
    }
  }

  loadGroup(groupName, options = {}) {
    if (this.destroyed) return Promise.reject(new Error("Asset manager has been destroyed"));
    return this.enqueueLoad(async () => {
      if (this.destroyed) throw new Error("Asset manager has been destroyed");
      const entries = validateAssetGroup(groupName, this.getGroup(groupName));
      // Cache keys are global to a Phaser Game, not to an asset group. Refuse
      // a second, incompatible definition rather than silently reusing the
      // first group's texture/audio under the wrong URL or loader type.
      for (const entry of entries) {
        const shared = this.sharedResources.get(resourceIdFor(entry));
        if (shared && shared.signature !== resourceSignature(entry, this.basePath)) {
          throw new Error(
            `Conflicting asset definition for key "${entry.key}" in group "${groupName}": ` +
            "the key is already registered with a different type, URL, or frame configuration"
          );
        }
      }
      const alreadyLoaded = this.groups.get(groupName);
      if (alreadyLoaded) {
        alreadyLoaded.references += 1;
        return { group: groupName, loaded: 0, skipped: entries.length };
      }

      const loader = this.scene.load;
      for (const entry of entries) {
        if (entry.type === "spritesheet" && !entry.frameConfig) {
          throw new Error(`Spritesheet "${entry.key}" has no frameConfig`);
        }
        const loaderMethod = {
          audio: "audio",
          spritesheet: "spritesheet",
          svg: "svg",
          image: "image"
        }[entry.type || "image"];
        if (typeof loader[loaderMethod] !== "function") {
          throw new Error(`Phaser loader does not support "${entry.type || "image"}" assets in group "${groupName}"`);
        }
      }
      const initiallyPending = entries.filter((entry) => !this.hasAsset(entry.key, entry.type));
      let loadedByManager = [];

      if (initiallyPending.length > 0) {
        try {
          await this.waitForLoaderIdle(loader);
          if (this.destroyed) throw new Error("Asset manager has been destroyed");

          // A legacy preload or another loader owner may have populated these
          // cache keys while this request waited for Phaser to become idle.
          // Recheck before queueing so those resources remain externally owned.
          loadedByManager = entries.filter((entry) => !this.hasAsset(entry.key, entry.type));
          this.metrics.requested += loadedByManager.length;
          if (loadedByManager.length > 0) {
            await this.loadPendingAssets(loader, groupName, loadedByManager);
          }
          if (this.destroyed) throw new Error("Asset manager has been destroyed");
        } catch (error) {
          // Roll back only files this request actually queued. A failed wait
          // must never remove an asset loaded by a legacy Phaser preload.
          if (loadedByManager.length > 0) this.rollbackPendingAssets(loadedByManager);
          throw error;
        }
      }

      for (const entry of entries) {
        const resourceId = resourceIdFor(entry);
        let resource = this.sharedResources.get(resourceId);
        const loadedHere = loadedByManager.some((item) =>
          item.key === entry.key && (item.type || "image") === (entry.type || "image")
        );
        if (!resource) {
          resource = {
            key: entry.key,
            type: entry.type || "image",
            signature: resourceSignature(entry, this.basePath),
            references: 0,
            owned: loadedHere
          };
          this.sharedResources.set(resourceId, resource);
        } else if (loadedHere) {
          // A retained zero-reference record may outlive an externally-owned
          // cache entry. If that entry was removed and this manager loads it
          // again, ownership transfers to the manager that performed the load.
          resource.owned = true;
        }
        resource.references += 1;
        this.localResources.set(resourceId, (this.localResources.get(resourceId) || 0) + 1);
      }
      this.groups.set(groupName, { entries, references: 1 });
      if (typeof options.onProgress === "function") options.onProgress(1);
      return { group: groupName, loaded: loadedByManager.length, skipped: entries.length - loadedByManager.length };
    });
  }

  queueEntry(loader, entry) {
    const url = resolveAssetUrl(entry, this.basePath);
    switch (entry.type) {
      case "audio":
        loader.audio(entry.key, url);
        break;
      case "spritesheet":
        if (!entry.frameConfig) throw new Error(`Spritesheet "${entry.key}" has no frameConfig`);
        loader.spritesheet(entry.key, url, entry.frameConfig);
        break;
      case "svg":
        loader.svg(entry.key, url);
        break;
      case "image":
      default:
        loader.image(entry.key, url);
        break;
    }
  }

  releaseGroup(groupName) {
    const group = this.groups.get(groupName);
    if (!group) return { group: groupName, released: 0 };
    group.references -= 1;
    if (group.references > 0) return { group: groupName, released: 0 };

    let released = 0;
    for (const entry of group.entries) {
      const resourceId = resourceIdFor(entry);
      const resource = this.sharedResources.get(resourceId);
      if (!resource) continue;
      resource.references -= 1;
      const localCount = (this.localResources.get(resourceId) || 1) - 1;
      if (localCount > 0) this.localResources.set(resourceId, localCount);
      else this.localResources.delete(resourceId);
      if (resource.references > 0) continue;

      if (resource.owned) {
        // Audio and texture caches are separate namespaces. Never fall through
        // from a missing audio entry to a same-named texture key.
        if (resource.type === "audio") {
          if (this.scene.cache?.audio?.exists?.(resource.key)) {
            this.scene.cache.audio.remove(resource.key);
            released += 1;
          }
        } else if (this.scene.textures.exists(resource.key)) {
          this.scene.textures.remove(resource.key);
          released += 1;
        }
      }
      this.sharedResources.delete(resourceId);
    }
    this.groups.delete(groupName);
    return { group: groupName, released };
  }

  getStats() {
    return {
      ...this.metrics,
      loadedKeys: [...this.metrics.loadedKeys],
      failedKeys: [...this.metrics.failedKeys],
      activeGroups: [...this.groups.keys()],
      referencedAssets: this.localResources.size
    };
  }

  destroy(options = {}) {
    if (this.destroyed) return;
    this.destroyed = true;
    const scene = this.scene;
    if (this.activeLoadAbort) {
      this.activeLoadAbort(new Error("Asset manager has been destroyed"));
      this.activeLoadAbort = null;
    }
    for (const [event, handler] of this.listeners) scene.load.off(event, handler);
    this.listeners = [];
    for (const groupName of [...this.groups.keys()]) {
      const group = this.groups.get(groupName);
      if (group) group.references = 1;
      if (options.unload === false) {
        for (const entry of group?.entries || []) {
          const resourceId = resourceIdFor(entry);
          const resource = this.sharedResources.get(resourceId);
          if (!resource) continue;
          resource.references -= 1;
          // Keep the zero-reference record while the cache entry is retained.
          // A later scene can then inherit the original ownership/signature and
          // the final unload can still remove a manager-owned resource.
          if (resource.references < 0) resource.references = 0;
          const localCount = (this.localResources.get(resourceId) || 1) - 1;
          if (localCount > 0) this.localResources.set(resourceId, localCount);
          else this.localResources.delete(resourceId);
        }
        this.groups.delete(groupName);
      } else {
        this.releaseGroup(groupName);
      }
    }
    // Let an active Phaser batch finish so any successful sibling files can
    // be rolled back before dropping the scene reference.
    const pendingWork = this.sharedState.loadQueue;
    pendingWork.finally(() => {
      this.scene = null;
    });
  }
}

export default PhaserAssetManager;
