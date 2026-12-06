const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PROFILE_STATES = new Set(["idle", "attack"]);

function failure(code, message, detail = {}) {
  return { ok: false, diagnostic: { code, message, detail } };
}

function isPreviewResourcePath(value) {
  if (typeof value !== "string" ||
      !(value.startsWith("/assets/") || value.startsWith("/api/studio/assets?preview=")) ||
      value.includes("\\") || value.includes("\0")) return false;
  return !value.split(/[/?#]/).includes("..");
}

function integerInRange(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}

export function adaptUniversalPlantVisualForStandalone(asset) {
  if (!asset || asset.type !== "plant" || !asset.universalPackage) {
    return failure("UNIVERSAL_VISUAL_PACKAGE_REQUIRED", "Standalone visual adaptation requires a universal plant package.");
  }

  const universalPackage = asset.universalPackage;
  const manifest = universalPackage.manifest;
  const packageAsset = manifest?.assets?.find((item) => item?.id === asset.id);
  if (!packageAsset) {
    return failure("UNIVERSAL_ASSET_NOT_FOUND", "The requested plant is not declared in the package manifest.", { assetId: asset.id });
  }

  const allComponents = Array.isArray(manifest.components) ? manifest.components : [];
  const componentIds = Array.isArray(packageAsset.componentIds) ? packageAsset.componentIds : [];
  const linkedComponents = componentIds.length
    ? allComponents.filter((component) => componentIds.includes(component.id))
    : allComponents;
  const visualComponents = linkedComponents.filter((component) => component?.type === "VisualComponent");
  if (visualComponents.length !== 1) {
    return failure(
      "UNIVERSAL_VISUAL_COMPONENT_INVALID",
      "The requested plant must reference exactly one VisualComponent.",
      { assetId: asset.id, count: visualComponents.length }
    );
  }

  const visualResourceId = visualComponents[0].config?.resourceId;
  const resourcePaths = universalPackage.resourcePaths || {};
  const visualPath = resourcePaths[visualResourceId];
  if (typeof visualResourceId !== "string" || !isPreviewResourcePath(visualPath)) {
    return failure(
      "UNIVERSAL_VISUAL_RESOURCE_MISSING",
      "The VisualComponent resource could not be resolved to a temporary preview path.",
      { assetId: asset.id, resourceId: visualResourceId || null, path: visualPath || null }
    );
  }

  const animationComponents = linkedComponents.filter((component) => component?.type === "AnimationComponent");
  if (animationComponents.length > 1) {
    return failure(
      "UNIVERSAL_ANIMATION_COMPONENT_AMBIGUOUS",
      "The requested plant references more than one AnimationComponent.",
      { assetId: asset.id, count: animationComponents.length }
    );
  }

  const animationConfig = animationComponents[0]?.config || {};
  const declaredStates = animationConfig.states == null ? {} : animationConfig.states;
  if (!declaredStates || typeof declaredStates !== "object" || Array.isArray(declaredStates)) {
    return failure("UNIVERSAL_ANIMATION_STATES_INVALID", "AnimationComponent states must be an object.", { assetId: asset.id });
  }

  const suppliedSheet = animationConfig.spriteSheet;
  if (Object.keys(declaredStates).length > 0 && !suppliedSheet) {
    return failure(
      "UNIVERSAL_ANIMATION_SPRITE_SHEET_MISSING",
      "Animation states require sprite-sheet rows, columns, and frameCount.",
      { assetId: asset.id, componentId: animationComponents[0]?.id || null }
    );
  }
  const rows = suppliedSheet?.rows ?? 1;
  const columns = suppliedSheet?.columns ?? 1;
  const frameCount = suppliedSheet?.frameCount ?? 1;
  if (!integerInRange(rows, 1, 100) || !integerInRange(columns, 1, 100) ||
      !integerInRange(frameCount, 1, 100) || rows * columns !== frameCount) {
    return failure(
      "UNIVERSAL_ANIMATION_SPRITE_SHEET_INVALID",
      "AnimationComponent sprite-sheet dimensions must be valid and rows × columns must equal frameCount.",
      { assetId: asset.id, rows, columns, frameCount }
    );
  }

  const animationProfile = {};
  const stateAnimations = {};
  for (const [stateId, declaredState] of Object.entries(declaredStates)) {
    if (!ID.test(stateId) || !declaredState || typeof declaredState !== "object" || Array.isArray(declaredState) ||
        !integerInRange(declaredState.frameCount, 1, 100)) {
      return failure(
        "UNIVERSAL_ANIMATION_STATE_INVALID",
        "An AnimationComponent state has an invalid ID or frameCount.",
        { assetId: asset.id, stateId }
      );
    }

    const startFrame = declaredState.startFrame ?? 0;
    const endFrame = declaredState.endFrame ?? startFrame + declaredState.frameCount - 1;
    const fps = declaredState.fps ?? suppliedSheet?.fps ?? (stateId === "idle" ? 6 : 12);
    if (declaredState.frameCount > frameCount ||
        !integerInRange(startFrame, 0, declaredState.frameCount - 1) ||
        !integerInRange(endFrame, startFrame, declaredState.frameCount - 1) ||
        !Number.isFinite(fps) || fps < 1 || fps > 30 ||
        (declaredState.loop != null && typeof declaredState.loop !== "boolean")) {
      return failure(
        "UNIVERSAL_ANIMATION_STATE_RANGE_INVALID",
        "An AnimationComponent state has an invalid frame range, frame rate, or loop value.",
        { assetId: asset.id, stateId, startFrame, endFrame, fps, frameCount }
      );
    }

    const resourceId = declaredState.resourceId || visualResourceId;
    const statePath = resourcePaths[resourceId];
    if (!isPreviewResourcePath(statePath)) {
      return failure(
        "UNIVERSAL_ANIMATION_RESOURCE_MISSING",
        "An AnimationComponent state resource could not be resolved to a temporary preview path.",
        { assetId: asset.id, stateId, resourceId, path: statePath || null }
      );
    }

    const loop = declaredState.loop ?? stateId === "idle";
    if (PROFILE_STATES.has(stateId) && statePath === visualPath) {
      animationProfile[stateId] = { startFrame, endFrame, fps, loop };
    } else {
      stateAnimations[stateId] = {
        path: statePath,
        rows,
        columns,
        frameCount,
        startFrame,
        endFrame,
        fps,
        loop
      };
    }
  }

  const capabilities = Array.isArray(manifest.capabilities) ? manifest.capabilities : [];
  return {
    ok: true,
    asset: {
      ...asset,
      path: visualPath,
      previewUrl: visualPath,
      rows,
      columns,
      frameCount,
      spriteSheet: frameCount > 1,
      animationProfile,
      stateAnimations,
      universalAnimationStateIds: Object.keys(declaredStates),
      universalAnimationProfileStates: Object.keys(animationProfile),
      universalVisualOnly: capabilities.length === 0 && !asset.combat?.mode
    }
  };
}
