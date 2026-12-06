export function isValidStandaloneResourceId(id) {
  return typeof id === "string" && id.length > 0 && id.length <= 64 && id === id.trim();
}

export function replaceResourcePaths(asset, replacements) {
  if (!asset || typeof asset !== "object" || Array.isArray(asset)) return asset;
  const replaced = { ...asset };
  for (const key of ["path", "previewUrl"]) {
    if (typeof replaced[key] === "string") replaced[key] = replacements.get(replaced[key]) || replaced[key];
  }
  if (asset.resourcePaths && typeof asset.resourcePaths === "object") {
    replaced.resourcePaths = Object.fromEntries(Object.entries(asset.resourcePaths).map(([id, resourcePath]) =>
      [id, typeof resourcePath === "string" ? (replacements.get(resourcePath) || resourcePath) : resourcePath]));
  }
  if (asset.universalPackage && typeof asset.universalPackage === "object") {
    const universalPackage = { ...asset.universalPackage };
    if (universalPackage.resourcePaths && typeof universalPackage.resourcePaths === "object") {
      universalPackage.resourcePaths = Object.fromEntries(Object.entries(universalPackage.resourcePaths).map(([id, resourcePath]) =>
        [id, typeof resourcePath === "string" ? (replacements.get(resourcePath) || resourcePath) : resourcePath]));
    }
    if (universalPackage.manifest && typeof universalPackage.manifest === "object") {
      const manifest = { ...universalPackage.manifest };
      if (Array.isArray(manifest.resources)) {
        manifest.resources = manifest.resources.map((resource) => {
          if (!resource || typeof resource !== "object") return resource;
          return {
            ...resource,
            path: typeof resource.path === "string" ? (replacements.get(resource.path) || resource.path) : resource.path
          };
        });
      }
      universalPackage.manifest = manifest;
    }
    replaced.universalPackage = universalPackage;
  }
  return replaced;
}
