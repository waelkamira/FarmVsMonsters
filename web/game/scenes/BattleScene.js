import { Scene, Input, Math as PhaserMath } from "phaser";
import { requestBattleRetry } from "../battleRetry.mjs";
import { loadBattleHudDraft } from "../studio/battleHudDraftStore.mjs";
import { createBattleHudButtons } from "./BattleHudButtons.js";
import { formatBattleWaveProgress } from "./BattleHudProgress.mjs";
import { resolveWaveProgress } from "./WaveProgressBar.mjs";
import { calculateSeedCardIconLayout } from "./SeedCardIconLayout.mjs";
import { translate } from "../../app/LocaleProvider";
import { PhaserAssetManager } from "../services/assetManager.mjs";
import { VFXManager } from "../vfx/VFXManager.mjs";
import { createDefaultVFXRegistry } from "../vfx/createDefaultVFXRegistry.mjs";
import { getPlantVFXProfile } from "../vfx/PlantVFXProfiles.mjs";
import { getProjectileVFXProfile } from "../vfx/ProjectileVFXProfiles.mjs";
import { getMonsterReactionProfile, getPlantAnimationProfile } from "../visuals/PlantMonsterVisualProfiles.mjs";
import { createStudioAnimationProfile } from "../studio/animationProfiles.mjs";
import { resolvePlantProjectileRangeStage } from "../studio/attackRangeCells.mjs";
import { normalizePlantAttackCooldowns, advancePlantAttackCooldowns, findReadyPlantAttackIndex } from "../studio/plantAttackCadence.mjs";
import { getStageDifficultyRecipe } from "../studio/stageDifficultyRecipes.mjs";
import { resolveStagePlantCombatProfile } from "../studio/stagePlantScaling.mjs";
import { createDefaultUnifiedMonsterCombatProfile } from "../studio/unifiedMonsterCombatProfile.mjs";
import { getSpriteFrameRectangles } from "../studio/spriteSheetGrid.mjs";
import { getStudioAtlasAnimationDefinitions, getStudioAtlasFrameAnchor, getStudioAtlasFrameName, getStudioAtlasVisibleFrameSize, registerStudioTrimmedAtlasFrames, resolveStudioAtlasAnimationName } from "../studio/atlasRuntime.mjs";
import { createPhaserSkeletalRig } from "../studio/phaserSkeletalRig.mjs";
import { createCutoutRigDefinition, resolveCutoutAnimationState } from "../studio/cutoutPackageImporter.mjs";
import { calculateCutoutUniformScale, calculateUniformFitScale } from "../studio/cutoutRigScale.mjs";
import { RIG as PVZCutoutRig } from "../studio/pvzRig.mjs";
import { getFarmerSheetReferenceHeight, resolveFarmerFrameOrigin, resolveFarmerSheetScale } from "../visuals/farmerFrameQuality.mjs";
import { createSkeletalAnimationController, resolveSkeletalIdleClip } from "../studio/animationStateMachine.mjs";
import { resolveCharacterAnimationState, resolveCharacterMovementState } from "../studio/characterAnimationStateRuntime.mjs";
import { shouldPlayCharacterAnimation } from "../studio/characterAnimationPlayback.mjs";
import { circleIntersectsConvexPolygon, convexPolygonsOverlap } from "../studio/skeletalCollision.mjs";
import { transformRigHitboxToWorld, transformRigPointToWorld } from "../studio/skeletalWorldTransform.mjs";
import { getProjectileTrajectoryOffset, getProjectileTrajectoryPoint, getProjectileLaunchPoint, getProjectileTrajectoryAngle } from "../studio/projectileTrajectory.mjs";
import { DEFAULT_PROJECTILE_IMPACT_ANCHOR, resolveProjectileImpactPoint } from "../studio/projectileImpactAnchor.mjs";
import { createStudioMonsterProfile, normalizeStudioMonsterProjectile, resolveStudioMonsterRuntimeProfile, selectWeightedStudioMonster } from "../studio/monsterProfiles.mjs";
import { canonicalPlantId } from "../studio/plantIdentity.mjs";
import { createStudioTestEvent, emitStudioTestEvent, resolveStudioTestTarget } from "../studio/studioTestProtocol.mjs";
import { playFxKitProfileEffect, resolveFxKitAttackRuntime, applyFxKitTimelineToAnimationProfile } from "../fxkit/battleAdapter.mjs";
import { ATTACK, sampleKeys, scalePose, moveOffsets, HIT_KEYS } from "../fxkit/anim.mjs";
import { createFullSpriteMotionController } from "../studio/fullSpriteMotion.mjs";
import { normalizeMonsterBehavior } from "../studio/monsterEventRuntime.mjs";
import { createMonsterBattleEvents } from "../studio/monsterBattleEvents.mjs";
import {
  advanceUnifiedCombat,
  createUnifiedCombatState,
  mirrorUnifiedAttackGeometry,
  resolveUnifiedGridAttackRangeUnits,
  resolveUnifiedCollisionBounds,
  resolveUnifiedEdgeDistance,
  resolveUnifiedGridCellDistance,
  resolveUnifiedTargetBodyBounds,
  resolveUnifiedHitAreaBounds
} from "../rules/unifiedCombatEngine.mjs";
import { resolveUnifiedMonsterFrameGeometry } from "../rules/unifiedMonsterFrameGeometry.mjs";

import { hydrateUniversalMonsterBehavior, hydrateUniversalPlantCombat } from "../studio/capabilityRuntime.mjs";
import { getRequiredMonsterTestScenarios } from "../studio/monsterLifecycle.mjs";
import { isSingleImageMonsterJumpEnabled, resolveSingleImageMonsterJumpStep, resolveSingleImageMonsterJumpRandomRanges, resolveSingleImageMonsterAuthoredMotion, resolveSingleImageMonsterMotionState, resolveSingleImageMonsterVisualState } from "../studio/singleImageMonsterRuntime.mjs";
import { resolveMonsterStatusEffect, resolveMonsterStatusEffectId } from "../studio/monsterStatusEffects.mjs";
import { PVZStatusEffects } from "../vfx/effects/PVZStatusEffects.mjs";
import { attachElectricTreePlantFX } from "../vfx/effects/ElectricTreePlantFX.mjs";

// Studio stage rosters are the only source of gameplay plant and monster content.
import { createSeededRandom } from "../rules/seededRandom.mjs";
import { normalizeSeedLoadout, MAX_SEED_PACKETS } from "../rules/seedLoadout.mjs";
import { createCombatEventLog, appendCombatEvent } from "../rules/combatEventLog.mjs";
import gridCalibration from "../data/farm-grid-calibration.json";
import { gridCellCenter as getGridCellCenter, gridCellPolygon, loadStageGrid, resolveGridCellFromBoardCoordinates, validateGridNodes } from "../studio/battleGridMesh.mjs";
import soundAssets from "../data/sound-assets.json";
import effectSoundAssets from "../data/effect-sound-assets.json";
import { EffectDirector, detectEffectQuality } from "../vfx/effects/EffectDirector.mjs";
import { AmbientFX } from "../vfx/effects/AmbientFX.mjs";
import { resolveAssignedEffectIds } from "../vfx/effects/effectAssignments.mjs";
import { getEffect } from "../vfx/effects/effectLibrary.mjs";
import {
  INITIAL_ENERGY,
  ENERGY_PICKUP_TTL_MS,
  collectEnergy,
  isWaveComplete,
  isPhaseOneVictory,
  loadUnlockedPlantIds
} from "../rules/phaseOneRules.mjs";
import {
  resolvePlantPlacement,
  resolvePlantUproot,
  applyHitPointsDamage,
  resolveMonsterLaneStep,
  resolveProjectileLaneStep,
  calculateStatusEffectDamage,
  selectFarmerMeleeTarget,
  selectNearestLaneTarget,
  advanceCooldown,
  resolveStageMonsterGroupSpawnStep,
  findNextConfiguredMonsterWave,
} from "../rules/combatSimulation.mjs";
import {
  PHASE_ONE_FARMER,
  PHASE_ONE_TIMING,
  getMonsterCombatStats,
  getMonsterIncomingDamageMultiplier
} from "../rules/phaseOneCombatContract.mjs";

const LANES = gridCalibration.grid.rows;
const COLUMNS = gridCalibration.grid.columns;
const REFERENCE_CELL_SIZE = 160;
const CHARACTER_CELL_OCCUPANCY = 0.72;
// Keep seed packets clear of the top HUD while moving them slightly upward.
const SEED_PACKET_ROW_Y = 144;
async function applyStudioBattleHudLayout(scene, overrideLayout = null) {
  try {
    const applyVersion = (scene.studioHudLayoutApplyVersion || 0) + 1;
    scene.studioHudLayoutApplyVersion = applyVersion;
    if (!scene.studioHudLayoutMessageHandler) {
      const handler = (event) => {
        if (event.source !== window.parent || event.origin !== window.location.origin ||
            event.data?.type !== "farm-studio-battle-hud-layout" ||
            Number(event.data.stage) !== Number(scene.stageNumber)) return;
        const layout = event.data.layout;
        if (!layout || !Array.isArray(layout.elements)) return;
        applyStudioBattleHudLayout(scene, layout);
      };
      window.addEventListener("message", handler);
      scene.studioHudLayoutMessageHandler = handler;
      scene.events.once("shutdown", () => window.removeEventListener("message", handler));
      const gridHandler = (event) => {
        if (event.source !== window.parent || event.origin !== window.location.origin ||
            event.data?.type !== "farm-studio-battle-hud-editor-grid" ||
            Number(event.data.stage) !== Number(scene.stageNumber) || !scene.isStudioHudEditorPreview) return;
        scene.plantingGrid?.setVisible(event.data.visible === true);
        // The hover cell is gameplay feedback, not part of the editor's placement grid.
        scene.plantingPreview?.clear?.();
        scene.plantingPreview?.setVisible(false);
      };
      window.addEventListener("message", gridHandler);
      scene.studioHudEditorGridMessageHandler = gridHandler;
      scene.events.once("shutdown", () => window.removeEventListener("message", gridHandler));
      const meshHandler = (event) => {
        if (event.source !== window.parent || event.origin !== window.location.origin ||
            event.data?.type !== "farm-studio-battle-grid" ||
            Number(event.data.stage) !== Number(scene.stageNumber) || !scene.isStudioHudEditorPreview) return;
        const candidate = event.data.controlPoints;
        if (!validateGridNodes(candidate, COLUMNS, LANES).valid) return;
        scene.gridNodes = candidate.map((line) => line.map((point) => ({ x: Number(point.x), y: Number(point.y) })));
        scene.laneYs = Array.from({ length: LANES }, (_, row) => Array.from({ length: COLUMNS }, (_, col) => scene.gridCellCenter(col, row).y).reduce((sum, y) => sum + y, 0) / COLUMNS);
        scene.drawPlantingGrid();
        scene.plants?.forEach((plant) => {
          if (!Number.isInteger(plant.col) || !Number.isInteger(plant.row) || !plant.view?.active) return;
          const anchor = scene.plantingCellCenter(plant.col, plant.row);
          plant.x = anchor.x;
          plant.y = anchor.y;
          plant.view.setPosition(anchor.x, anchor.y);
        });
        scene.monsters?.forEach((monster) => {
          if (!Number.isInteger(monster.row) || !Number.isFinite(monster.localX) || !monster.view?.active) return;
          monster.combatGridCell = null;
          const anchor = scene.monsterLanePoint(monster.localX, monster.row);
          monster.x = anchor.x;
          monster.y = anchor.y;
          monster.view.setPosition(anchor.x, anchor.y + (monster.statusEffectModifiers?.verticalOffset || 0));
        });
      };
      window.addEventListener("message", meshHandler);
      scene.studioBattleGridMessageHandler = meshHandler;
      scene.events.once("shutdown", () => window.removeEventListener("message", meshHandler));
    }
    // In local development, the saved Studio draft is the live gameplay source
    // until Release Center publishes it. Production players keep reading the
    // published snapshot unless an authenticated Studio preview is requested.
    const studioPreview = new URLSearchParams(window.location.search).get("studioHudPreview") === "1" || process.env.NODE_ENV !== "production";
    let draft = null;
    let hasLocalStageDraft = false;
    if (!overrideLayout && studioPreview) {
      try {
        draft = await loadBattleHudDraft();
        const stageKey = String(scene.stageNumber);
        const changedStages = Array.isArray(draft?.changedStages) ? draft.changedStages.map(String) : Object.keys(draft?.layouts || {});
        hasLocalStageDraft = changedStages.includes(stageKey) && Boolean(draft?.layouts?.[stageKey]);
      } catch (error) {
        console.warn("[BattleHUD] Could not read the local Studio preview draft", error);
      }
    }
    let payload = null;
    // A local draft is already the freshest authoring state for this stage.
    // Avoid a private-branch request when that draft is available.
    if (!overrideLayout && !hasLocalStageDraft) {
      try {
        const response = await fetch("/api/studio/battle-hud?stage=" + scene.stageNumber + (studioPreview ? "&preview=1" : ""), { cache: "no-store", credentials: "same-origin" });
        const raw = await response.text();
        try { payload = raw ? JSON.parse(raw) : null; }
        catch {
          console.warn("[BattleHUD] Layout API returned a non-JSON response", response.status);
        }
        if (!response.ok || !payload || typeof payload !== "object") {
          console.warn("[BattleHUD] Layout API could not load this stage", response.status, payload?.error || "Empty response");
          payload = null;
        }
      } catch (error) {
        console.warn("[BattleHUD] Layout API request failed; checking the local Studio preview draft", error);
      }
    }
    const activeLayout = overrideLayout || (hasLocalStageDraft ? draft.layouts[String(scene.stageNumber)] : payload?.layout) || {};
    if (applyVersion !== scene.studioHudLayoutApplyVersion) return;
    const elements = Array.isArray(activeLayout.elements) ? activeLayout.elements.filter(element => element?.id !== "plant-tray") : [];
    const backgroundAsset = activeLayout.background;
    const reportStudioHudError = (phase, message) => {
      if (!studioPreview || new URLSearchParams(window.location.search).get("studioHudEditor") !== "1" || window.parent === window) return;
      window.parent.postMessage({
        type: "farm-studio-battle-scene-error",
        stage: scene.stageNumber,
        phase,
        message: String(message || "Unknown HUD asset error").slice(0, 240)
      }, window.location.origin);
    };
    if (typeof backgroundAsset === "string" && ((backgroundAsset.startsWith("data:image/") && backgroundAsset.includes(";base64,")) || ((backgroundAsset.startsWith("/assets/") || backgroundAsset.startsWith("/api/studio/assets?preview=") || backgroundAsset.startsWith("/api/studio/battle-hud?asset=")) && !backgroundAsset.includes("..")))) {
      if (scene.studioHudBackgroundSource !== backgroundAsset) {
        scene.studioHudBackgroundVersion = (scene.studioHudBackgroundVersion || 0) + 1;
        scene.studioHudBackgroundSource = backgroundAsset;
      }
      const backgroundKey = "studio-battle-hud-background-" + scene.stageNumber + "-" + scene.studioHudBackgroundVersion;
      const applyBackground = () => {
        if (!scene.sys?.isActive() || !scene.farmBackground?.active ||
            scene.studioHudBackgroundSource !== backgroundAsset || !scene.textures.exists(backgroundKey)) return false;
        scene.farmBackground.setTexture(backgroundKey).setDisplaySize(1120, 680).setPosition(560, 340).setDepth(-5).setVisible(true);
        scene.fallbackFieldGraphics?.setVisible(false);
        scene.fallbackFieldLabels?.forEach(label => label.setVisible(false));
        return true;
      };
      if (!scene.textures.exists(backgroundKey)) {
        try {
          // Fetch the asset explicitly so HTTP/API failures are distinguishable
          // from a browser image decoder failure. Object URLs also avoid handing
          // Phaser a route URL that may be rewritten or served with an error body.
          const assetResponse = backgroundAsset.startsWith("data:image/")
            ? null
            : await fetch(backgroundAsset, { cache: "no-store", credentials: "same-origin" });
          if (assetResponse && !assetResponse.ok) {
            const responseText = (await assetResponse.text()).slice(0, 240);
            const message = "Stage background request failed: HTTP " + assetResponse.status + " " +
              (assetResponse.statusText || "unknown") + "; content-type=" +
              (assetResponse.headers.get("content-type") || "missing") + "; response=" +
              (responseText || "<empty response body>");
            console.error("[BattleHUD] " + message, { stage: scene.stageNumber, url: backgroundAsset });
            reportStudioHudError("stage-background-http", message);
          } else {
            const blob = assetResponse ? await assetResponse.blob() : null;
            const contentType = blob?.type || backgroundAsset.slice(5, backgroundAsset.indexOf(";"));
            if (blob && (!contentType.startsWith("image/") || blob.size === 0)) {
              const message = "Stage background response is not a usable image (" + contentType + ", " + blob.size + " bytes).";
              console.error("[BattleHUD] " + message, { stage: scene.stageNumber });
              reportStudioHudError("stage-background-response", message);
            } else {
              const image = new Image();
              const objectUrl = blob ? URL.createObjectURL(blob) : backgroundAsset;
              await new Promise((resolve) => {
                let completed = false;
                let timeoutId = null;
                const finish = () => {
                  if (completed) return;
                  completed = true;
                  if (timeoutId !== null) window.clearTimeout(timeoutId);
                  if (blob) URL.revokeObjectURL(objectUrl);
                  resolve();
                };
                timeoutId = window.setTimeout(() => {
                  const message = "Stage background image decoding timed out.";
                  console.error("[BattleHUD] " + message, { stage: scene.stageNumber, url: backgroundAsset });
                  reportStudioHudError("stage-background-timeout", message);
                  finish();
                }, 12_000);
                image.onload = () => {
                  if (!scene.sys?.isActive() || applyVersion !== scene.studioHudLayoutApplyVersion) {
                    finish();
                    return;
                  }
                  if (!scene.textures.exists(backgroundKey)) scene.textures.addImage(backgroundKey, image);
                  applyBackground();
                  finish();
                };
                image.onerror = () => {
                  const message = "Browser could not decode stage background image (" + contentType + ").";
                  console.error("[BattleHUD] " + message, {
                    stage: scene.stageNumber,
                    bytes: blob?.size ?? null,
                    source: blob ? "fetched-blob" : "data-url"
                  });
                  reportStudioHudError("stage-background-decode", message);
                  finish();
                };
                image.src = objectUrl;
              });
            }
          }
        } catch (error) {
          const message = "Stage background loading failed: " + (error?.message || String(error));
          console.error("[BattleHUD] " + message, { stage: scene.stageNumber });
          reportStudioHudError("stage-background-fetch", message);
        }
      } else {
        applyBackground();
      }
    } else if (scene.farmBackground?.active) {
      scene.studioHudBackgroundSource = "";
      const baseKey = scene.baseFarmBackgroundTexture || "farm-battlefield";
      if (scene.textures.exists(baseKey)) {
        scene.farmBackground.setTexture(baseKey).setDisplaySize(1120, 597.33).setPosition(560, 340).setDepth(-5).setVisible(true);
        scene.fallbackFieldGraphics?.setVisible(false);
        scene.fallbackFieldLabels?.forEach(label => label.setVisible(false));
      } else {
        scene.farmBackground?.setVisible(false);
        scene.fallbackFieldGraphics?.setVisible(true);
        scene.fallbackFieldLabels?.forEach(label => label.setVisible(true));
      }
    }

    if (applyVersion !== scene.studioHudLayoutApplyVersion) return;
    // Keep the battlefield hidden until the single resolved background source
    // has either loaded or definitively fallen back. Never flash the old image. 
    if (scene.farmBackground?.active && !scene.farmBackground.visible) {
      const fallbackKey = scene.baseFarmBackgroundTexture || "farm-battlefield";
      if (scene.textures.exists(fallbackKey)) {
        scene.farmBackground.setTexture(fallbackKey).setDisplaySize(1120, 597.33).setPosition(560, 340).setDepth(-5).setVisible(true);
        scene.fallbackFieldGraphics?.setVisible(false);
        scene.fallbackFieldLabels?.forEach(label => label.setVisible(false));
      } else {
        scene.fallbackFieldGraphics?.setVisible(true);
        scene.fallbackFieldLabels?.forEach(label => label.setVisible(true));
      }
    }
    // A custom image named "wave-progress-frame" is optional. When present,
    // its bounds become the frame for the generated bar; without it, the bar
    // uses a neutral default geometry and never requires stage-specific art.
    const waveProgressElement = elements.find(element =>
      element.id === "wave-progress-bar"
    );
    const waveFrameElement = elements.find(element =>
      element.visible !== false && (element.waveProgressFrame === true ||
      ((element.id === "wave-progress-frame" || element.id.startsWith("custom-image-")) &&
        /wave-progress-frame|إطار شريط الموجات/i.test(
          String(element.assetName || "") + " " + String(element.label || "")
        )))
    );
    const waveBoundsSource = waveProgressElement || waveFrameElement;
    scene.waveProgressFrameBounds = waveBoundsSource
      ? {
          x: Number(waveBoundsSource.x) || 560,
          y: Number(waveBoundsSource.y) || 82,
          width: Math.max(120, Number(waveBoundsSource.width) || 620),
          height: Math.max(16, Number(waveBoundsSource.height) || 30)
        }
      : { x: 560, y: 82, width: 620, height: 30 };
    scene.waveProgressGraphics?.setVisible(waveProgressElement?.visible !== false);
    scene.refreshWaveProgressBar?.();

    const direct = {
      energy: [scene.energyValueText],
      score: [scene.hudValueTexts?.[0]],
      health: [scene.hudValueTexts?.[1]],
      "stage-progress": [scene.hudValueTexts?.[2]],
      defeated: [scene.hudValueTexts?.[3]],
      wave: [scene.waveProgressLabel],
      "monster-count": [scene.waveText],
      instruction: [scene.battleInstructionHint], message: [scene.messageText],
      farmer: [scene.caveman], menu: [scene.battleMenuControl], audio: []
    };
    const plantCards = Object.values(scene.plantCardsByType || {}).filter(card => card?.active);
    const plantCardElements = elements.filter(element => /^plant-card-/.test(element.id));
    // Keep the functional seed-card tray in its own higher stacking context.
    // Decorative artwork can never cover the plant cards, regardless of saved z values.
    const hasPlantCards = plantCards.length > 0 || plantCardElements.length > 0;
    const plantCardsLayer = hasPlantCards
      ? (scene.studioHudPlantCardsLayer?.active ? scene.studioHudPlantCardsLayer : scene.add.layer().setDepth(20))
      : scene.studioHudPlantCardsLayer;
    if (hasPlantCards) {
      scene.studioHudPlantCardsLayer = plantCardsLayer;
      plantCards.forEach(card => {
        if (card.displayList !== plantCardsLayer) plantCardsLayer.add(card);
      });
    }
    const hasExplicitPlantCardSelection = activeLayout.plantCardIdsExplicit === true || (Array.isArray(activeLayout.plantCardIds) && activeLayout.plantCardIds.length > 0) || plantCardElements.length > 0;
    if (hasExplicitPlantCardSelection) {
      const configuredIds = new Set(plantCardElements.length
        ? plantCardElements.filter(element => element.visible !== false).map(element => canonicalPlantId(element.plantId || ""))
        : (Array.isArray(activeLayout.plantCardIds) ? activeLayout.plantCardIds : []).map(canonicalPlantId));
      Object.entries(scene.plantCardsByType || {}).forEach(([type, card]) => card?.setVisible(configuredIds.has(type)));
    }
    const boundElements = [];
    const missingElements = [];
    // Uploaded images are painted directly above the battlefield background.
    // This dedicated layer stays below every functional HUD/gameplay object.
    const hasDecorativeImages = elements.some(element => element.id === "custom-image" || element.id.startsWith("custom-image-"));
    const decorativeLayer = hasDecorativeImages
      ? (scene.studioHudDecorativeLayer?.active ? scene.studioHudDecorativeLayer.setDepth(0.5) : scene.add.layer().setDepth(0.5))
      : scene.studioHudDecorativeLayer;
    if (hasDecorativeImages) scene.studioHudDecorativeLayer = decorativeLayer;
    const invoke = {
      pause: () => scene.pauseGame?.(), settings: () => scene.openSettingsMenu?.(), speed: () => scene.toggleBattleSpeed?.(),
      audio: () => scene.openAudioMenu?.(), journal: () => scene.toggleCollectionMenu?.(), inventory: () => scene.openInventory?.(),
      plants: () => scene.openCollectionMenuTab?.("plants"), phases: () => scene.openCollectionMenuTab?.("phases"), monsters: () => scene.openCollectionMenuTab?.("monsters")
    };
    for (const element of elements) {
      // The generated progress bar is rendered by waveProgressGraphics and
      // controlled through waveProgressFrameBounds, not a standalone Phaser object.
      if (element.id === "plant-cards-container" || element.id === "wave-progress-bar") continue;
      let targets = (direct[element.id] || []).filter(item => item?.active);
      if (!targets.length && /^plant-card-/.test(element.id)) {
        const type = element.plantId ? canonicalPlantId(element.plantId) : "";
        let card = type ? scene.plantCardsByType?.[type] : plantCards[Number(element.id.split("-").pop()) - 1];
        if (!card?.active && type) {
          const plant = scene.studioPlantsByType?.[type];
          if (plant && typeof scene.createPlantCard === "function") {
            if (!Array.isArray(scene.stagePlantEntries)) scene.stagePlantEntries = [];
            if (!scene.stagePlantEntries.some(entry => canonicalPlantId(entry.id) === type)) {
              scene.stagePlantEntries.push({ id: plant.id, unlocked: true, enabled: true, visible: true });
            }
            card = scene.createPlantCard(
              element.x,
              String(plant.name || plant.id || type).toUpperCase().slice(0, 18),
              String(plant.combat?.energyCost ?? 0),
              type,
              null,
              plant.textureKey,
              element.y
            );
            scene.plantCardsByType ||= {};
            scene.plantCardsByType[type] = card;
          }
        }
        if (card?.active) {
          if (plantCardsLayer && card.displayList !== plantCardsLayer) plantCardsLayer.add(card);
          targets = [card];
        }
      }
      if (element.id === "custom-image" || element.id.startsWith("custom-image-")) {
        let imageElement = scene[element.id];
        if (!imageElement?.active) {
          imageElement = scene.add.container(element.x, element.y).setSize(element.width, element.height);
          decorativeLayer.add(imageElement);
          scene[element.id] = imageElement;
        }
        if (imageElement.displayList !== decorativeLayer) decorativeLayer.add(imageElement);
        const assetSource = typeof element.asset === "string" ? element.asset : "";
        if (assetSource && imageElement.getData("studioAssetSource") !== assetSource) {
          try {
            const trustedGitHubPreview = /^https:\/\/raw\.githubusercontent\.com\/waelkamira\/FarmVsMonsters\/[^/]+(?:\/[^/]+)*\/web\/public\/assets\/studio\/battle-hud\//.test(assetSource);
            const allowedSource = assetSource.startsWith("data:image/") ||
              (assetSource.startsWith("/assets/") && !assetSource.includes("..")) ||
              (assetSource.startsWith("/api/studio/battle-hud?asset=") && !assetSource.includes("..")) || trustedGitHubPreview;
            if (!allowedSource) throw new Error("مسار صورة العنصر غير صالح: " + element.id);
            imageElement.removeAll(true);
            const textureKey = "studio-hud-image-" + scene.stageNumber + "-" + element.id.replace(/[^a-zA-Z0-9_-]/g, "-");
            if (scene.textures.exists(textureKey)) scene.textures.remove(textureKey);
            const image = new Image();
            let imageSource = assetSource;
            let objectUrl = null;
            if (!assetSource.startsWith("data:image/")) {
              if (trustedGitHubPreview) {
                // Load the immutable GitHub image URL as an image element rather
                // than fetching it through the local Next.js proxy.
                image.crossOrigin = "anonymous";
                imageSource = assetSource;
              } else {
              const requestImage = async (source) => {
                const response = await fetch(source, { cache: "no-store", credentials: "same-origin" });
                if (!response.ok) {
                  const details = (await response.text().catch(() => "")).slice(0, 160);
                  throw new Error("HTTP " + response.status + " " + response.statusText + (details ? ": " + details : ""));
                }
                const blob = await response.blob();
                const contentType = (blob.type || response.headers.get("content-type") || "").split(";")[0].toLowerCase();
                if (!blob.size || (contentType && !contentType.startsWith("image/") && contentType !== "application/octet-stream")) {
                  throw new Error("استجابة الملف ليست صورة صالحة (" + (contentType || "نوع غير معروف") + ", " + blob.size + " bytes).");
                }
                return blob;
              };
              let blob;
              try {
                blob = await requestImage(assetSource);
              } catch (primaryError) {
                let fallbackSource = "";
                try {
                  const parsed = new URL(assetSource, window.location.origin);
                  if (parsed.pathname === "/api/studio/battle-hud") fallbackSource = parsed.searchParams.get("asset") || "";
                } catch {}
                if (!fallbackSource || !fallbackSource.startsWith("/assets/studio/battle-hud/") || fallbackSource.includes("..")) throw primaryError;
                try {
                  blob = await requestImage(fallbackSource);
                } catch (fallbackError) {
                  throw new Error("تعذر تحميل الملف من معاينة Studio (" + primaryError.message + ") أو من مجلد الأصول المحلي (" + fallbackError.message + ").");
                }
              }
              objectUrl = URL.createObjectURL(blob);
              imageSource = objectUrl;
              }
            }
            try {
              await new Promise((resolve, reject) => {
                image.onload = () => {
                  if (!scene.sys?.isActive() || applyVersion !== scene.studioHudLayoutApplyVersion) { resolve(); return; }
                  scene.textures.addImage(textureKey, image);
                  const artwork = scene.add.image(0, 0, textureKey).setDisplaySize(element.width, element.height);
                  imageElement.add(artwork);
                  const hit = scene.add.zone(0, 0, element.width, element.height).setSize(element.width, element.height);
                  imageElement.add(hit);
                  imageElement.setData("studioHit", hit);
                  imageElement.setData("studioArtwork", artwork);
                  imageElement.setData("studioAssetSource", assetSource);
                  resolve();
                };
                image.onerror = () => reject(new Error("تعذر فك ترميز الصورة المختارة."));
                image.src = imageSource;
              });
            } finally {
              if (objectUrl) URL.revokeObjectURL(objectUrl);
            }
          } catch (error) {
            const reason = "تعذر تحميل صورة العنصر " + (element.assetName || element.label || element.id) + ": " + (error?.message || String(error));
            console.warn("[BattleHUD] " + reason, { stage: scene.stageNumber, elementId: element.id, assetSource });
            imageElement.setVisible(false);
            missingElements.push({ id: element.id, reason });
            continue;
          }
        }
        imageElement.setSize(element.width, element.height);
        targets = [imageElement];
      }
      if (element.id.startsWith("custom-button-")) {
        let button = scene[element.id];
        if (!button?.active) {
          button = scene.add.container(element.x, element.y).setDepth(90);
          const hit = scene.add.zone(0, 0, element.width, element.height)
            .setSize(element.width, element.height)
            .setInteractive({ useHandCursor: true });
          button.add(hit);
          button.setData("studioHit", hit);
          scene[element.id] = button;
        }
        targets = [button];
        const hit = button.getData("studioHit");
        hit?.removeAllListeners("pointerdown").removeInteractive()
          .setSize(element.width, element.height)
          .setInteractive({ useHandCursor: true })
          .on("pointerdown", () => invoke[element.action]?.());
      }
      if (!targets.length) {
        missingElements.push({ id: element.id, reason: "No live Phaser object matched this HUD element." });
        continue;
      }
      const baselines = scene.studioHudElementBaselines || (scene.studioHudElementBaselines = {});
      let baseline = baselines[element.id];
      if (!baseline || baseline.targets.length !== targets.length) {
        const centerX = targets.reduce((sum, item) => sum + item.x, 0) / targets.length;
        const centerY = targets.reduce((sum, item) => sum + item.y, 0) / targets.length;
        const bounds = targets.map(item => item.getBounds?.()).filter(Boolean);
        const width = bounds.length ? Math.max(...bounds.map(b => b.right)) - Math.min(...bounds.map(b => b.left)) : element.width;
        const height = bounds.length ? Math.max(...bounds.map(b => b.bottom)) - Math.min(...bounds.map(b => b.top)) : element.height;
        baseline = {
          centerX, centerY, width, height,
          targets: targets.map(item => ({ x: item.x, y: item.y, scaleX: item.scaleX, scaleY: item.scaleY }))
        };
        baselines[element.id] = baseline;
      }
      const scaleX = baseline.width > 0 ? element.width / baseline.width : 1;
      const scaleY = baseline.height > 0 ? element.height / baseline.height : 1;
      targets.forEach((target, targetIndex) => {
        if (element.id === "custom-image" || element.id.startsWith("custom-image-")) {
          target.setScale(1).setSize(element.width, element.height);
          target.getData("studioHit")?.setSize(element.width, element.height);
          target.getData("studioArtwork")?.setDisplaySize(element.width, element.height);
          target.getData("studioArtwork")?.setAlpha(element.opacity);
        }
        const originalPosition = baseline.targets[targetIndex];
        
        target.setPosition(element.x + (originalPosition.x - baseline.centerX), element.y + (originalPosition.y - baseline.centerY));
        const emptyEditorStatusMessage = scene.isStudioHudEditorPreview &&
          (element.id === "message" && !String(target.text || "").trim() || element.id === "instruction");
        target.setVisible(element.visible !== false && !emptyEditorStatusMessage);
        target.setRotation((Number(element.rotation) || 0) * Math.PI / 180);
        const isCustomImage = element.id === "custom-image" || element.id.startsWith("custom-image-");
        target.setDepth(isCustomImage
          // Depth is local to studioHudDecorativeLayer; uploaded artwork stays in its own background-art stack.
          // Uploaded art cannot cover any real gameplay or HUD element.
          ? (Number(element.z) || 0)
          : /^plant-card-/.test(element.id)
            ? 9.8 + PhaserMath.Clamp(Number(element.z) || 0, -100, 100) / 10000
            : 50 + (Number(element.z) || 0));
        if (target.setDisplaySize && element.id === "battlefield") target.setDisplaySize(element.width, element.height);
        else if (target.setScale && target.type !== "Text" && !element.id.startsWith("custom-button-") && element.id !== "custom-image" && !element.id.startsWith("custom-image-")) {
          target.setScale(originalPosition.scaleX * scaleX, originalPosition.scaleY * scaleY);
        }
      });
      const targetBounds = targets.map(target => target.getBounds?.()).filter(Boolean);
      if (targetBounds.length) {
        const left = Math.min(...targetBounds.map(bounds => bounds.left));
        const top = Math.min(...targetBounds.map(bounds => bounds.top));
        const right = Math.max(...targetBounds.map(bounds => bounds.right));
        const bottom = Math.max(...targetBounds.map(bounds => bounds.bottom));
        const primaryTarget = targets[0];
        const liveValues = {
          energy: scene.energyValueText?.text,
          score: scene.hudValueTexts?.[0]?.text,
          health: scene.hudValueTexts?.[1]?.text,
          "stage-progress": scene.hudValueTexts?.[2]?.text,
          defeated: scene.hudValueTexts?.[3]?.text,
          wave: scene.waveProgressLabel?.text,
          "monster-count": scene.waveText?.text
        };
        const plantArtwork = primaryTarget?.getData?.("plantArtwork");
        boundElements.push({
          id: element.id,
          x: (left + right) / 2,
          y: (top + bottom) / 2,
          width: right - left,
          height: bottom - top,
          targetCount: targets.length,
          targetTypes: targets.map(target => target.type || target.constructor?.name || "PhaserObject"),
          liveValue: liveValues[element.id] == null ? "" : String(liveValues[element.id]),
          plantId: element.plantId || "",
          plantCost: primaryTarget?.getData?.("plantCost")?.text || "",
          plantTextureKey: plantArtwork?.texture?.key || "",
          plantArtworkVisible: Boolean(plantArtwork?.visible)
        });
      } else {
        missingElements.push({ id: element.id, reason: "The live Phaser object has no measurable bounds." });
      }
    }
    scene.studioHudElementBindings = boundElements;
    scene.studioHudElementBindingIssues = missingElements;
    if (new URLSearchParams(window.location.search).get("studioHudEditor") === "1" && window.parent !== window) {
      window.parent.postMessage({ type: "farm-studio-battle-hud-bindings", stage: scene.stageNumber, elements: boundElements, missing: missingElements }, window.location.origin);
    }
  } catch (error) {
    const message = error?.message || String(error);
    // A failed layout request must resolve to the one explicit fallback, not
    // leave an older background visible underneath or above it.
    if (scene.farmBackground?.active) {
      const fallbackKey = scene.baseFarmBackgroundTexture || "farm-battlefield";
      if (scene.textures.exists(fallbackKey)) scene.farmBackground.setTexture(fallbackKey).setDisplaySize(1120, 597.33).setPosition(560, 340).setDepth(-5).setVisible(true);
      else {
        scene.farmBackground.setVisible(false);
        scene.fallbackFieldGraphics?.setVisible(true);
        scene.fallbackFieldLabels?.forEach(label => label.setVisible(true));
      }
    }
    console.warn("Studio battle HUD layout could not be applied.", error);
    if (new URLSearchParams(window.location.search).get("studioHudEditor") === "1" && window.parent !== window) {
      window.parent.postMessage({
        type: "farm-studio-battle-scene-error",
        stage: scene.stageNumber,
        phase: "hud-layout",
        message: message.slice(0, 240)
      }, window.location.origin);
    }
  }
}
// Reversible visual rarity palette for the current monster 01 archetypes.
// White is the baseline; stronger archetypes receive progressively richer tints.
const MONSTER_TIER_TINTS = { standard: 0xffffff };

const CAVEMAN_RETURN_SPEED = 420;

function getLanePerspectiveScale(laneYs, row) {
  const rowIndex = PhaserMath.Clamp(Number(row) || 0, 0, laneYs.length - 1);
  const laneGap = rowIndex < laneYs.length - 1
    ? laneYs[rowIndex + 1] - laneYs[rowIndex]
    : laneYs[rowIndex] - laneYs[rowIndex - 1];
  return PhaserMath.Clamp(laneGap / 54, 0.62, 1.08);
}


function getAtlasFrameDurationsMs(animation, fallbackFps) {
  if (!Array.isArray(animation?.frames)) return [];
  const fps = Number(animation.fps) || Number(fallbackFps) || 10;
  return animation.frames.map((reference, position) => {
    const inlineDuration = reference && typeof reference === "object"
      ? Number(reference.durationMs ?? reference.duration)
      : NaN;
    const arrayDuration = Number(animation.frameDurationsMs?.[position]);
    const duration = Number.isFinite(inlineDuration) && inlineDuration > 0 ? inlineDuration : arrayDuration;
    return Number.isFinite(duration) && duration > 0 ? duration : 1000 / fps;
  });
}

export default class BattleScene extends Scene {
  constructor() { super("BattleScene"); }

  // The farmhouse breach line is the actual left edge of the active grid.
  // Defeat is triggered only after a monster's lane position crosses this line.
  get homeLocalX() { return -this.gridWidth / 2; }

  get gridWidth() {
    const nodes = this.gridNodes || gridCalibration.grid.controlPoints;
    return nodes[0][COLUMNS].x - nodes[0][0].x;
  }

  get gridHeight() {
    const nodes = this.gridNodes || gridCalibration.grid.controlPoints;
    return nodes[LANES][0].y - nodes[0][0].y;
  }

  get cellWidth() { return this.gridWidth / COLUMNS; }
  get cellHeight() { return this.gridHeight / LANES; }
  get spawnLocalX() { return this.gridWidth / 2 + this.cellWidth * 0.5; }

  preload() {
    this.load.on("progress", (progress) => {
      if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("farm-battle-scene-load-progress", { detail: { progress } }));
    });
    this.load.on("loaderror", (file) => {
      if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("farm-battle-scene-load-error", {
        detail: { key: file?.key || "unknown", src: file?.src || "" }
      }));
    });
    const gridStage = Math.max(1, Math.min(100, Number(new URLSearchParams(window.location.search).get("stage")) || 1));
    this.load.json("battle-grid-layout", "/api/studio/battle-grid?stage=" + gridStage);
    // Observe the existing preload queue without changing asset keys, URLs,
    // spritesheet frame boundaries, or load order. Optional groups can migrate
    // to loadGroup() incrementally after their dependencies are documented.
    this.assetManager = new PhaserAssetManager(this);
    this.events.once("shutdown", () => {
      this.assetManager?.destroy();
      this.assetManager = null;
    });
    this.load.image("farm-battlefield", "/assets/backgrounds/farm-battlefield-clean.svg");
    // Collection screens still use the locked-card artwork; it is not part of the battle HUD.
    this.load.image("seed-card-locked", "/assets/items/ui/ui-seed-card-locked.png");
    this.load.image("inventory-wood-frame", "/assets/items/ui/ui-inventory-wood-fram.png");
    this.load.spritesheet("gold-coin", "/assets/items/currency/gold-coin.png", { frameWidth: 170, frameHeight: 170 });
    // Farmer sheets are queued after the stage roster is loaded so a stage can
    // replace the default farmer with its selected Studio farmer asset.
    // Phase 1 story artwork is not in the asset bundle yet. Its paths remain
    // documented in phase-one-story-assets.json, but must not be queued until
    // the authored files are committed (avoids guaranteed Phaser loaderror events).

    for (const asset of soundAssets.assets) {
      this.load.audio(asset.key, asset.path);
    }
    for (const asset of effectSoundAssets.assets) {
      this.load.audio(asset.key, asset.path);
    }
    const queuedRigPartTextures = new Set();
    const queuedMonsterAudio = new Set();
    const queuedMonsterProjectileTextures = new Set();
    // Studio keeps stable texture keys per asset ID. A scene restart can therefore
    // otherwise retain the previous image from Phaser's global texture/animation caches.
    const clearStudioTexture = (key) => {
      if (this.textures.exists(key)) this.textures.remove(key);
    };
    const clearStudioAnimation = (key) => {
      if (this.anims.exists(key)) this.anims.remove(key);
    };
    const queueStudioCharacterTexture = (entry, textureKey) => {
      clearStudioTexture(textureKey);
      const sourcePath = entry.path;
      const metadataPath = entry.atlasMetadataPath;
      if (entry.atlasFormat === "custom-trimmed-atlas-json") {
        this.load.image(textureKey, sourcePath);
      } else if (entry.atlasFormat === "sprite-sheet-json" && Array.isArray(entry.atlasFrames) && entry.atlasFrames[0]) {
        const frame = entry.atlasFrames[0];
        this.load.spritesheet(textureKey, sourcePath, {
          frameWidth: Number(entry.atlasFrameConfig?.frameWidth) || frame.width,
          frameHeight: Number(entry.atlasFrameConfig?.frameHeight) || frame.height,
          margin: Number(entry.atlasFrameConfig?.margin) || 0,
          spacing: Number(entry.atlasFrameConfig?.spacing) || 0
        });
      } else if (entry.atlasFormat && typeof metadataPath === "string" &&
          metadataPath.startsWith("/assets/") && !metadataPath.includes("..")) {
        this.load.atlas(textureKey, sourcePath, metadataPath);
      } else {
        this.load.image(textureKey, sourcePath);
      }
    };
    const queueRigPartTextures = (entry, variant) => {
      for (const part of entry.rigParts || []) {
        if (!part || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(part.id || "") || typeof part.path !== "string" ||
            !(part.path.startsWith("/assets/") || part.path.startsWith("/api/studio/assets?preview="))) continue;
        const key = "studio-rig-part-" + variant + "-" + part.id;
        if (queuedRigPartTextures.has(key)) continue;
        queuedRigPartTextures.add(key);
        clearStudioTexture(key);
        this.load.image(key, part.path);
      }
    };
    const queueCharacterStateTextures = (entry, variant, kind) => {
      for (const [stateId, state] of [...Object.entries(entry.stateAnimations || {}), ...(Array.isArray(entry.animationStates) ? entry.animationStates.filter((item) => item?.id).map((item) => [item.id, item]) : [])]) {
        const statePath = state?.previewUrl || state?.path;
        if (!state || !/^[a-z0-9-]+$/.test(stateId) || typeof statePath !== "string" ||
            !(statePath.startsWith("/assets/") || statePath.startsWith("/api/studio/assets?preview="))) continue;
        const key = "studio-" + kind + "-state-" + variant + "-" + entry.id + "-" + stateId;
        clearStudioTexture(key);
        clearStudioAnimation("studio-" + kind + "-" + entry.id + "-state-" + stateId);
        this.load.image(key, statePath);
      }
    };
    const queueStudioCatalog = (catalogKey) => {
      this.load.once("filecomplete-json-" + catalogKey, () => {
        const catalog = this.cache.json.get(catalogKey) || {};
        const entries = Array.isArray(catalog.plants) ? catalog.plants : Array.isArray(catalog.assets)
          ? catalog.assets.filter(asset => asset?.type === "plant" && (asset.status === "testing" || asset.status === "draft"))
          : [];
        const variant = catalogKey === "studio-test-catalog" ? "testing" : "published";
        if (!this.fxKitAtlasQueued && entries.some((entry) => entry.fxProfile?.profile?.projectile?.source === "frame")) {
          this.fxKitAtlasQueued = true;
          this.load.atlas("fxkit-sample-atlas", "/api/fx-kit/sample-atlas", "/fx-kit/data/atlas.json");
        }
        for (const rawEntry of entries) {
          const hydratedEntry = rawEntry?.universalPackage ? { ...rawEntry, combat: hydrateUniversalPlantCombat(rawEntry, rawEntry.combat) } : rawEntry;
          for (const sound of hydratedEntry?.atlasAudio || []) {
            const soundPath = sound?.previewUrl || sound?.path;
            const validSoundPath = typeof soundPath === "string" &&
              (soundPath.startsWith("/assets/audio/") || soundPath.startsWith("/api/studio/assets?preview=")) &&
              !soundPath.includes("..");
            if (!sound?.assetId || !sound.key?.startsWith("studio-plant-sound-") || !validSoundPath || queuedMonsterAudio.has(sound.key)) continue;
            queuedMonsterAudio.add(sound.key);
            this.load.audio(sound.key, soundPath);
          }
          if (!hydratedEntry || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(hydratedEntry.id || "") ||
              typeof hydratedEntry.path !== "string" || !(hydratedEntry.path.startsWith("/assets/") || hydratedEntry.path.startsWith("/api/studio/assets?preview="))) continue;
          const plantTextureKey = "studio-plant-" + variant + "-" + hydratedEntry.id;
          clearStudioTexture(plantTextureKey);
          clearStudioAnimation("studio-" + hydratedEntry.id + "-idle");
          clearStudioAnimation("studio-" + hydratedEntry.id + "-attack");
          for (const animationName of Object.keys(hydratedEntry.atlasAnimations || {})) {
            clearStudioAnimation("studio-" + hydratedEntry.id + "-" + animationName);
          }
          queueStudioCharacterTexture(hydratedEntry, plantTextureKey);
          queueRigPartTextures(hydratedEntry, variant);
          queueCharacterStateTextures(hydratedEntry, variant, "plant");
          const combatProjectilePath = hydratedEntry.combat?.projectile?.previewUrl || hydratedEntry.combat?.projectile?.path;
          if (hydratedEntry.combat?.mode === "projectile" && typeof combatProjectilePath === "string" &&
              (combatProjectilePath.startsWith("/assets/") || combatProjectilePath.startsWith("/api/studio/assets?preview=")) &&
              !combatProjectilePath.includes("..")) {
            const projectileTextureKey = "studio-projectile-" + variant + "-" + hydratedEntry.id;
            clearStudioTexture(projectileTextureKey);
            clearStudioAnimation("studio-projectile-" + hydratedEntry.id);
            this.load.image(projectileTextureKey, combatProjectilePath);
          }
          const behaviorAttacks = hydratedEntry.monsterProductionProfile?.behavior?.attacks || hydratedEntry.monsterBehavior?.attacks || [];
          for (const attack of behaviorAttacks) {
            const projectile = attack?.projectile;
            if (attack?.kind !== "projectile" || !projectile?.assetId || !projectile.key?.startsWith("studio-monster-projectile-") || typeof projectile.path !== "string" || !["/assets/projectiles/monsters/", "/assets/projectiles/plants/", "/assets/projectiles/shared/"].some((prefix) => projectile.path.startsWith(prefix)) || projectile.path.includes("..") || queuedMonsterProjectileTextures.has(projectile.key)) continue;
            queuedMonsterProjectileTextures.add(projectile.key);
            clearStudioTexture(projectile.key);
            this.load.image(projectile.key, projectile.path);
          }
          const attachment = hydratedEntry.fxProfile?.profile?.projectileAttachment;
          const attachmentPath = attachment?.previewUrl || attachment?.path || combatProjectilePath;
          if (attachment?.assetId && typeof attachmentPath === "string" &&
              (attachmentPath.startsWith("/assets/") || attachmentPath.startsWith("/api/studio/assets?preview=")) &&
              !attachmentPath.includes("..")) {
            const attachmentKey = "studio-fx-loadout-projectile-" + variant + "-" + hydratedEntry.id;
            clearStudioTexture(attachmentKey);
            this.load.image(attachmentKey, attachmentPath);
          }
          const fxProjectile = hydratedEntry.fxProfile?.profile?.projectile;
          if (fxProjectile?.source === "custom" && typeof fxProjectile.custom === "string" && /^data:image\/(?:png|webp|jpeg|gif);base64,/i.test(fxProjectile.custom)) {
            const fxProjectileTextureKey = "studio-fx-projectile-" + variant + "-" + hydratedEntry.id;
            clearStudioTexture(fxProjectileTextureKey);
            this.load.image(fxProjectileTextureKey, fxProjectile.custom);
          }
        }
      });
    };
    const queueStudioMonsterCatalog = (catalogKey) => {
      this.load.once("filecomplete-json-" + catalogKey, () => {
        const entries = this.cache.json.get(catalogKey)?.monsters || [];
        const variant = catalogKey === "studio-test-monster-catalog" ? "testing" : "published";
        for (const entry of entries) {
          if (!entry || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.id || "") ||
              typeof entry.path !== "string" || !(entry.path.startsWith("/assets/") || entry.path.startsWith("/api/studio/assets?preview="))) continue;
          const monsterTextureKey = "studio-monster-" + variant + "-" + entry.id;
          clearStudioTexture(monsterTextureKey);
          clearStudioAnimation("studio-monster-" + entry.id + "-idle");
          clearStudioAnimation("studio-monster-" + entry.id + "-move");
          clearStudioAnimation("studio-monster-" + entry.id + "-attack");
          for (const animationName of Object.keys(entry.atlasAnimations || {})) {
            clearStudioAnimation("studio-monster-" + entry.id + "-" + animationName);
          }
          queueStudioCharacterTexture(entry, monsterTextureKey);
          const behaviorEvents = entry.monsterProductionProfile?.behavior?.events || entry.monsterBehavior?.events || {};
          for (const event of Object.values(behaviorEvents)) for (const step of event?.steps || []) {
            if (step?.kind !== "sound") continue;
            for (const sound of step.sounds || []) {
              const soundPath = sound?.previewUrl || sound?.path;
              const validSoundPath = typeof soundPath === "string" &&
                (soundPath.startsWith("/assets/audio/") || soundPath.startsWith("/api/studio/assets?preview=")) &&
                !soundPath.includes("..");
              if (!sound?.assetId || !sound.key?.startsWith("studio-monster-sound-") || !validSoundPath || queuedMonsterAudio.has(sound.key)) continue;
              queuedMonsterAudio.add(sound.key);
              this.load.audio(sound.key, soundPath);
            }
          }
          const hydratedMonsterBehavior = hydrateUniversalMonsterBehavior(entry, entry.monsterProductionProfile?.behavior || entry.monsterBehavior);
          const behaviorAttacks = hydratedMonsterBehavior?.attacks || [];
          const unifiedAttacks = entry.unifiedCombatProfile?.attacks || [];
          for (const attack of [...behaviorAttacks, ...unifiedAttacks]) {
            const projectile = attack?.projectile;
            const projectilePath = projectile?.previewUrl || projectile?.path;
            const validProjectilePath = typeof projectilePath === "string" &&
              (["/assets/projectiles/monsters/", "/assets/projectiles/plants/", "/assets/projectiles/shared/"].some((prefix) => projectilePath.startsWith(prefix)) || projectilePath.startsWith("/api/studio/assets?preview=")) &&
              !projectilePath.includes("..");
            if ((attack?.kind !== "projectile" && attack?.means !== "projectile") || attack.enabled === false || !projectile?.assetId ||
                !projectile.key?.startsWith("studio-monster-projectile-") ||
                projectile.key !== "studio-monster-projectile-" + projectile.assetId ||
                !validProjectilePath || queuedMonsterProjectileTextures.has(projectile.key)) continue;
            queuedMonsterProjectileTextures.add(projectile.key);
            clearStudioTexture(projectile.key);
            this.load.image(projectile.key, projectilePath);
          }
          const attachment = entry.fxProfile?.profile?.projectileAttachment;
          const combatProjectilePath = entry.combat?.projectile?.previewUrl || entry.combat?.projectile?.path;
          const attachmentPath = attachment?.previewUrl || attachment?.path || combatProjectilePath;
          if (attachment?.assetId && typeof attachmentPath === "string" &&
              (attachmentPath.startsWith("/assets/") || attachmentPath.startsWith("/api/studio/assets?preview=")) &&
              !attachmentPath.includes("..")) {
            const attachmentKey = "studio-fx-loadout-projectile-" + variant + "-" + entry.id;
            clearStudioTexture(attachmentKey);
            this.load.image(attachmentKey, attachmentPath);
          }
          if (typeof combatProjectilePath === "string" &&
              (combatProjectilePath.startsWith("/assets/") || combatProjectilePath.startsWith("/api/studio/assets?preview=")) &&
              !combatProjectilePath.includes("..")) {
            const projectileKey = "studio-projectile-" + variant + "-" + entry.id;
            clearStudioTexture(projectileKey);
            this.load.image(projectileKey, combatProjectilePath);
          }
          queueRigPartTextures(entry, variant);
          queueCharacterStateTextures(entry, variant, "monster");
        }
      });
    };
    queueStudioCatalog("studio-published-catalog");
    queueStudioCatalog("studio-test-catalog");
    this.load.json("studio-published-catalog", "/assets/studio-plant-catalog.json");
    queueStudioMonsterCatalog("studio-published-monster-catalog");
    queueStudioMonsterCatalog("studio-test-monster-catalog");
    this.load.json("studio-published-monster-catalog", "/assets/studio-monster-catalog.json");
    // Draft catalogs are private Studio data. Public gameplay must not request
    // these endpoints: production intentionally exposes only published assets.
    const studioQuery = new URLSearchParams(window.location.search);
    const studioDraftPreview = studioQuery.get("studioPlaytest") === "1" || studioQuery.get("studioHudPreview") === "1" || process.env.NODE_ENV !== "production";
    if (studioDraftPreview) {
      this.load.json("studio-test-catalog", "/api/studio/assets?catalog=testing");
      this.load.json("studio-test-monster-catalog", "/api/studio/assets?catalog=testing-monsters");
    }
    this.load.once("filecomplete-json-stage-encounter-config", () => {
      const requestedStage = Number(new URLSearchParams(window.location.search).get("stage"));
      const stageNumber = Number.isInteger(requestedStage) ? Math.max(1, Math.min(100, requestedStage)) : 1;
      const stagePayload = this.cache.json.get("stage-encounter-config") || {};
      const stageConfig = stagePayload.stages?.[String(stageNumber)];
      const selectedFarmer = (stagePayload.farmerAssets || []).find((asset) => asset?.id === stageConfig?.farmerId && asset?.status !== "archived");
      const farmerKeys = ["farmer-idle", "farmer-run", "farmer-walk", "farmer-jump", "farmer-plant", "farmer-collect", "farmer-uproot", "farmer-attack", "farmer-hit", "farmer-death"];
      const farmerTextureUrl = selectedFarmer?.previewUrl || selectedFarmer?.path;
      const frameConfig = selectedFarmer?.atlasFrameConfig || {};
      const frameWidth = Number(frameConfig.frameWidth) || 0;
      const frameHeight = Number(frameConfig.frameHeight) || 0;
      const customTrimmedFarmerReady = Boolean(farmerTextureUrl && selectedFarmer?.atlasFormat === "custom-trimmed-atlas-json" && Array.isArray(selectedFarmer.atlasFrames) && selectedFarmer.atlasFrames.length > 0 && selectedFarmer.atlasAnimations && typeof selectedFarmer.atlasAnimations === "object");
      const customFarmerReady = Boolean(farmerTextureUrl && ((selectedFarmer.atlasFormat === "sprite-sheet-json" && frameWidth > 0 && frameHeight > 0) || customTrimmedFarmerReady) && selectedFarmer.atlasAnimations && typeof selectedFarmer.atlasAnimations === "object");
      if (customFarmerReady) {
        this.stageFarmerAtlasAnimations = selectedFarmer.atlasAnimations;
        this.stageFarmerAtlasFrames = selectedFarmer.atlasFrames || [];
        this.stageFarmerAtlasFrameConfig = selectedFarmer.atlasFrameConfig || {};
        this.stageFarmerAssetId = selectedFarmer.id;
        this.stageFarmerScaleMultiplier = Math.max(0.25, Math.min(10, Number(selectedFarmer.farmerProfile?.sizePercent || 100) / 100));
        this.stageFarmerFlipX = selectedFarmer.flipX === true;
        if (customTrimmedFarmerReady) {
          this.stageFarmerCustomTrimmedAtlas = true;
          this.load.image("farmer-idle", farmerTextureUrl);
        } else {
          this.stageFarmerCustomTrimmedAtlas = false;
          for (const key of farmerKeys) this.load.spritesheet(key, farmerTextureUrl, { frameWidth, frameHeight, margin: 0, spacing: 0 });
        }
      } else {
        const splitFarmerReady = Boolean(selectedFarmer?.atlasFormat === "split-spritesheet-manifest" && selectedFarmer.farmerAnimationSheets?.idle?.path);
        this.stageFarmerAtlasAnimations = null;
        this.stageFarmerAtlasFrames = [];
        this.stageFarmerCustomTrimmedAtlas = false;
        if (splitFarmerReady) {
          this.stageFarmerAssetId = selectedFarmer.id;
          this.stageFarmerScaleMultiplier = Math.max(0.25, Math.min(10, Number(selectedFarmer.farmerProfile?.sizePercent || 100) / 100));
          this.stageFarmerFlipX = selectedFarmer.flipX === true;
          const splitSheets = selectedFarmer.farmerAnimationSheets;
          for (const state of ["run", "walk", "jump", "idle", "plant", "collect", "uproot", "attack", "hit", "death"]) {
            const sheet = splitSheets[state];
            this.load.spritesheet("farmer-" + state, sheet.path, {
              frameWidth: Number(sheet.frameConfig.frameWidth),
              frameHeight: Number(sheet.frameConfig.frameHeight),
              margin: 0,
              spacing: 0
            });
          }
        } else {
          // Keep the shipped default farmer loader unchanged unless a split-sheet farmer is explicitly selected.
          this.stageFarmerAssetId = null;
          this.stageFarmerScaleMultiplier = 1;
          this.stageFarmerFlipX = false;
          this.load.spritesheet("farmer-run", "/assets/characters/farmer/farmer-run.png", { frameWidth: 360, frameHeight: 430 });
          this.load.spritesheet("farmer-walk", "/assets/characters/farmer/farmer-walk.png", { frameWidth: 360, frameHeight: 430 });
          this.load.spritesheet("farmer-jump", "/assets/characters/farmer/farmer-jump.png", { frameWidth: 216, frameHeight: 720 });
          this.load.spritesheet("farmer-idle", "/assets/characters/farmer/farmer-idle.png", { frameWidth: 540, frameHeight: 360 });
          this.load.spritesheet("farmer-plant", "/assets/characters/farmer/farmer-plant.png", { frameWidth: 360, frameHeight: 430, margin: 0, spacing: 0 });
          this.load.spritesheet("farmer-collect", "/assets/characters/farmer/farmer-collect.png", { frameWidth: 180, frameHeight: 360 });
          this.load.spritesheet("farmer-uproot", "/assets/characters/farmer/farmer-uproot.png", { frameWidth: 360, frameHeight: 430 });
          this.load.spritesheet("farmer-attack", "/assets/characters/farmer/farmer-attack.png", { frameWidth: 180, frameHeight: 360 });
          this.load.spritesheet("farmer-hit", "/assets/characters/farmer/farmer-hit.png", { frameWidth: 152, frameHeight: 430 });
          this.load.spritesheet("farmer-death", "/assets/characters/farmer/farmer-death.png", { frameWidth: 152, frameHeight: 430 });
        }
      }
    });
    // Battle HUD owns the per-stage battlefield background. Do not preload
    // stageEncounterConfig.background here: it is not a competing source.
    this.load.json("stage-encounter-config", "/api/studio/stage-encounters");
    this.load.on("loaderror", (file) => {
      if (file.key === "farm-battlefield") this.backgroundAssetFailed = true;
      if (file.key.startsWith("farmer-")) this.farmerAssetFailed = true;

      if (file.key.startsWith("sfx-")) {
        this.failedSoundAssets = this.failedSoundAssets || [];
        this.failedSoundAssets.push(file.key);
      }
    });
  }

  create() {
    this.restartRequested = false;
    if (typeof window !== "undefined") window.__farmBattleSceneCreatePhase = "initialize-stage";
    this.isPaused = false;
    const requestedStage = Number(new URLSearchParams(window.location.search).get("stage"));
    this.stageNumber = Number.isInteger(requestedStage) ? Math.max(1, Math.min(100, requestedStage)) : 1;
    const remoteGridNodes = this.cache.json.get("battle-grid-layout")?.controlPoints;
    this.gridNodes = validateGridNodes(remoteGridNodes, COLUMNS, LANES).valid
      ? remoteGridNodes.map((line) => line.map((point) => ({ x: Number(point.x), y: Number(point.y) })))
      : loadStageGrid(this.stageNumber, gridCalibration.grid.controlPoints);
    const studioTestParams = new URLSearchParams(window.location.search);
    this.isStudioPlaytest = studioTestParams.get("studioPlaytest") === "1";
    this.isStudioHudEditorPreview = studioTestParams.get("studioHudEditor") === "1";
    if (this.isStudioHudEditorPreview && typeof window !== "undefined") {
      window.__farmStudioBattleHudScene = this;
      this.events.once("shutdown", () => {
        if (window.__farmStudioBattleHudScene === this) delete window.__farmStudioBattleHudScene;
      });
    }
    this.studioTestTarget = resolveStudioTestTarget(studioTestParams);
    this.studioTestType = this.studioTestTarget.type;
    this.studioTestId = this.studioTestTarget.assetId;
    this.studioTestSessionId = this.studioTestTarget.sessionId;
    this.isStudioCutoutReview = this.isStudioPlaytest && this.studioTestType === "monster" && studioTestParams.get("cutoutReview") === "1";
    this.studioMonsterTestId = this.studioTestType === "monster" ? this.studioTestId : "";
    this.studioMonsterTestSessionId = this.studioMonsterTestId ? this.studioTestSessionId : "";
    this.studioMonsterTestScenarios = new Set();
    this.studioTestEventLog = [];
    const stageConfigPayload = this.cache.json.get("stage-encounter-config") || {};
    this.isLocalStagePlaytest = stageConfigPayload.localPlaytest === true;
    this.stageEncounterConfig = stageConfigPayload.stages?.[String(this.stageNumber)] || null;
    // Missing or unpublished stage data is an empty roster, never a request to
    // restore the retired built-in campaign plants or monster waves.
    this.stageMonsterRosterConfigured = true;
    this.stageMonsterEntries = (this.stageEncounterConfig?.monsters || []).filter(entry => entry.enabled !== false);
    this.stageWaveCount = Math.max(1, ...this.stageMonsterEntries.map(entry => Math.max(1, Number(entry.wave) || 1)));
    this.totalConfiguredMonsters = Array.from({ length: this.stageWaveCount }, (_, index) =>
      this.stageMonsterEntries.filter(entry => Number(entry.wave || 1) === index + 1)
        .reduce((sum, entry) => sum + Math.max(1, Number(entry.count) || 1), 0)
    ).reduce((sum, count) => sum + count, 0);
    this.stagePlantRosterConfigured = true;
    this.stagePlantEntries = (this.stageEncounterConfig?.plants || []).filter(entry => entry.enabled !== false && entry.visible !== false);
    // Keep every battle VFX subsystem on the same hardware-aware quality budget.
    this.graphicsQuality = detectEffectQuality(this);
    this.vfxManager = new VFXManager(this, {
      registry: createDefaultVFXRegistry(),
      config: { quality: this.graphicsQuality },
      limits: { maxActiveBursts: 24 }
    });
    this.events.once("shutdown", () => {
      this.vfxManager?.destroy();
      this.vfxManager = null;
    });
    // مكتبة التأثيرات (صورة + صوت) المعيّنة من الاستوديو. تجميلية فقط.
    this.effectDirector = new EffectDirector(this, {
      quality: this.graphicsQuality,
      // Respect Phaser's master mute/volume. Do not read an unset scene.effectsVolume:
      // an undefined value is interpreted as zero and would silently disable all FX audio.
      getVolume: () => {
        if (this.sound?.mute) return 0;
        const masterVolume = Number(this.sound?.volume);
        return Math.round((Number.isFinite(masterVolume) ? masterVolume : 1) * 100);
      },
      reducedMotion: typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches)
    });
    this.events.once("shutdown", () => {
      this.stopAllAuthoredSfx();
      this.effectDirector?.destroy();
      this.effectDirector = null;
    });
    PVZStatusEffects.init(this);
    // Unified monster events: the same module the Studio test arena uses.
    this.monsterEvents = createMonsterBattleEvents({ host: this.createMonsterEventHost() });
    if (this.studioTestType === "plant" && typeof window !== "undefined") {
      this.handleStudioPlantTestCommandMessage = (event) => {
        if (event.source !== window.parent || event.origin !== window.location.origin ||
            event.data?.type !== "farm-studio-test-command" || event.data?.entityType !== "plant" ||
            event.data?.assetId !== this.studioTestId || event.data?.sessionId !== this.studioTestSessionId) return;
        this.handleStudioPlantTestCommand(event.data.command);
      };
      window.addEventListener("message", this.handleStudioPlantTestCommandMessage);
      this.events.once("shutdown", () => window.removeEventListener("message", this.handleStudioPlantTestCommandMessage));
    }
    if (this.studioMonsterTestId && typeof window !== "undefined") {
      this.handleMonsterTestCommand = (event) => {
        const genericCommand = event.data?.type === "farm-studio-test-command" && event.data?.entityType === "monster";
        const legacyCommand = event.data?.type === "farm-monster-test-command";
        if (event.source !== window.parent || event.origin !== window.location.origin || (!genericCommand && !legacyCommand) ||
            event.data?.assetId !== this.studioMonsterTestId || event.data?.sessionId !== this.studioMonsterTestSessionId) return;
        const monster = this.monsters.find((item) => item.alive && item.studioMonster?.id === this.studioMonsterTestId);
        if (!monster) return;
        let command = event.data.command;
        if (genericCommand && command === "hit") command = "hurt";
        if (this.isStudioCutoutReview && typeof command === "string" && command.startsWith("cutout-animation:")) {
          const animationId = command.slice("cutout-animation:".length);
          const definition = monster.studioCutoutAnimations?.[animationId];
          if (!definition || !monster.studioCutoutRig) return;
          resetMovementTestPosition();
          monster.speed = 0;
          monster.isEating = false;
          monster.isEatingIce = false;
          monster.isJumping = false;
          monster.eventMotion = null;
          monster.testArenaSuppressAttacks = true;
          monster.studioCutoutReviewAnimationId = animationId;
          monster.studioCutoutRig.setDefinition(definition);
          monster.studioCutoutRig.play(1);
          const previewCycleMs = Math.max(400, Math.min(6000, 1000 / Math.max(0.1, Number(definition.freq) || 1)));
          this.time.delayedCall(previewCycleMs, () => {
            if (!this.sys.isActive() || monster.studioCutoutReviewAnimationId !== animationId || !monster.view?.active) return;
            window.parent.postMessage({
              type: "farm-monster-cutout-animation-previewed",
              assetId: this.studioMonsterTestId,
              sessionId: this.studioMonsterTestSessionId,
              animationId
            }, window.location.origin);
          });
          return;
        }
        if (command !== "run") monster.testArenaRunRequested = false;
        const baseSpeed = Math.max(1, Number(monster.combatProfile?.maxSpeed) || Number(monster.speed) || 30);
        const runThreshold = Math.max(12, (Number(monster.combatProfile?.maxSpeed) || 30) * 0.6);
        const walkSpeed = Math.max(1, Math.min(baseSpeed, runThreshold * 0.5));
        const runSpeed = Math.max(baseSpeed * 1.5, runThreshold * 1.25);
        const resetMovementTestPosition = () => {
          const target = this.testArenaTarget;
          monster.alive = true;
          monster.hp = Math.max(1, Number(monster.maxHp) || Number(monster.hp) || 1);
          if (target?.view?.active) {
            const targetPoint = this.gridCellCenter(target.col, monster.row);
            const targetLanePoint = this.worldToLane(targetPoint);
            target.row = monster.row; target.x = targetPoint.x; target.y = targetPoint.y; target.localX = targetLanePoint.localX;
            target.view.setPosition(targetPoint.x, targetPoint.y);
            monster.localX = target.localX + 360;
            const monsterPoint = this.monsterLanePoint(monster.localX, monster.row);
            monster.x = monsterPoint.x; monster.y = monsterPoint.y;
            monster.view.setPosition(monsterPoint.x, monsterPoint.y);
          }
          if (this.isStudioPlaytest) this.resetMonsterStatusEffectsForTest(monster);
          else if ((monster.freezeStage || 0) > 0) this.restoreMonsterAfterFreeze(monster);
          monster.freezeStage = 0; monster.freezeRemainingMs = 0; monster.freezeFullHoldMs = 0; monster.freezeRecoveryMs = 0; monster.iceBiteCooldownMs = 0;
          monster.singleImageStatus = ""; monster.singleImageStatusUntil = 0; monster.eventMotion = null;
          monster.isEating = false; monster.isEatingIce = false; monster.isJumping = false;
          monster.speed = baseSpeed;
          monster.attackCooldown = 10000; monster.jumpCooldown = 10000;
          monster.testArenaRunRequested = false; monster.testArenaSuppressAttacks = true;
          monster.lastMonsterMovementState = null;
        };
        if (genericCommand && command === "spawn") {
          resetMovementTestPosition();
          this.emitMonsterEvent(monster, "spawn");
          this.recordStudioTestEvent("spawn", "monster");
        }
        else if (command === "idle") { resetMovementTestPosition(); monster.speed = 0; this.emitMonsterEvent(monster, "idle"); }
        else if (command === "walk") { resetMovementTestPosition(); monster.speed = walkSpeed; this.emitMonsterEvent(monster, "walk"); }
        else if (command === "run") { resetMovementTestPosition(); monster.speed = runSpeed; monster.testArenaRunRequested = true; monster.eventMotion = { state: "run", until: (Number(this.time?.now) || 0) + 1200 }; this.emitMonsterEvent(monster, "run"); }
        else if (command === "jump" && isSingleImageMonsterJumpEnabled(monster.studioMonster?.singleImageProfile)) { resetMovementTestPosition(); monster.jumpCooldown = 0; monster.speed = baseSpeed; monster.jumpCooldown = 0; monster.testArenaJumpRequested = true; monster.eventMotion = { state: "jump", until: (Number(this.time?.now) || 0) + 1200 }; this.emitMonsterEvent(monster, "jump"); }
        else if ((command === "attack" || command === "projectile") && this.testArenaTarget?.view?.active) {
          resetMovementTestPosition(); monster.testArenaSuppressAttacks = false;
          const target = this.testArenaTarget;
          const targetPoint = this.gridCellCenter(target.col, monster.row);
          const targetLanePoint = this.worldToLane(targetPoint);
          target.row = monster.row;
          target.x = targetPoint.x; target.y = targetPoint.y; target.localX = targetLanePoint.localX;
          target.view.setPosition(targetPoint.x, targetPoint.y);
          const configuredAttack = (monster.studioMonster?.monsterBehavior?.attacks || []).find((attack) => attack.kind === "projectile" && attack.enabled !== false) || (monster.studioMonster?.monsterBehavior?.attacks || []).find((attack) => attack.id === "primary" && attack.enabled !== false);
          const rangedAttack = (monster.studioMonster?.combat?.mode === "projectile" && monster.studioMonster?.combat?.projectile?.path) || (configuredAttack?.kind === "projectile" && (configuredAttack.projectile?.key || monster.studioMonster?.combat?.projectile?.path));
          const attackRange = Math.max(24, Number(configuredAttack?.projectile?.range) || Number(configuredAttack?.projectile?.settings?.range) || Number(monster.combatProfile?.attackRange) || 170);
          const biteReach = Math.max(24, Number(monster.combatProfile?.biteReach) || 92);
          monster.localX = target.localX + (rangedAttack ? attackRange - 12 : biteReach + 8);
          const monsterPoint = this.monsterLanePoint(monster.localX, monster.row);
          monster.x = monsterPoint.x; monster.y = monsterPoint.y;
          monster.view.setPosition(monsterPoint.x, monsterPoint.y);
          monster.isEating = false; monster.attackCooldown = 0; monster.speed = baseSpeed;
        }
        else if (command === "land") { monster.eventMotion = null; monster.isJumping = false; this.emitMonsterEvent(monster, "land"); this.recordStudioMonsterTestScenario(monster, "land"); }
        else if (command === "hurt") { resetMovementTestPosition(); this.applyMonsterDamage(monster, Math.max(1, Math.round(monster.maxHp * 0.08))); if (genericCommand) this.recordStudioTestEvent("hit", "monster"); }
        else if (command === "hurt-heavy") { resetMovementTestPosition(); this.applyMonsterDamage(monster, Math.max(1, Math.round(monster.maxHp * 0.3))); }
        else if (command === "explosion") { resetMovementTestPosition(); monster.singleImageStatus = "explosion"; monster.singleImageStatusUntil = (Number(this.time?.now) || 0) + 700; this.emitMonsterEvent(monster, "explosion"); }
        else if (command === "death") { resetMovementTestPosition(); this.applyMonsterDamage(monster, Math.max(1, monster.hp + 1)); }
        else if (typeof command === "string" && command.startsWith("status-effect-")) { resetMovementTestPosition(); const effectId = command.slice(14); const point = this.effectPoint(monster.view); this.applyCharacterStateFromEffects([effectId], "hit", point); this.playMonsterStatusEffectVisuals(monster, [effectId], point); this.applyMonsterStatusEffects(monster, [effectId]); this.emitMonsterEvent(monster, command, { effectId }); }
        else if (typeof command === "string" && command.startsWith("status-")) { resetMovementTestPosition(); const status = command.slice(7); const configured = Object.entries(monster.studioMonster?.monsterStatusEffects?.effects || {}).find(([,binding]) => binding?.enabled === true && binding.stateId === status); if (configured) { const point = this.effectPoint(monster.view); this.applyCharacterStateFromEffects([configured[0]], "hit", point); this.playMonsterStatusEffectVisuals(monster, [configured[0]], point); this.applyMonsterStatusEffects(monster, [configured[0]]); } else { monster.singleImageStatus = status; monster.singleImageStatusUntil = (Number(this.time?.now) || 0) + 1100; if (status === "freeze") { monster.freezeStage = 1; monster.freezeRemainingMs = 1100; } this.emitMonsterEvent(monster, command); } }
      };
      window.addEventListener("message", this.handleMonsterTestCommand);
      window.parent?.postMessage?.({ type: "farm-monster-test-ready", assetId: this.studioMonsterTestId, sessionId: this.studioMonsterTestSessionId }, window.location.origin);
      this.events.once("shutdown", () => window.removeEventListener("message", this.handleMonsterTestCommand));
    }
    this.events.once("shutdown", () => {
      this.monsterEvents?.dispose();
      this.monsterEvents = null;
    });
    this.ambientFx = new AmbientFX(this, {
      quality: this.graphicsQuality,
      reducedMotion: typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches)
    });
    this.ambientFx.applyStageAtmosphere(this.stageNumber);
    this.events.once("shutdown", () => { this.ambientFx?.destroy(); this.ambientFx = null; });
    const publishedStudioPlants = this.cache.json.get("studio-published-catalog")?.plants || [];
    const testCatalog = this.cache.json.get("studio-test-catalog") || {};
    const testStudioPlants = Array.isArray(testCatalog.plants) ? testCatalog.plants : Array.isArray(testCatalog.assets)
      ? testCatalog.assets.filter(asset => asset?.type === "plant" && (asset.status === "testing" || asset.status === "draft"))
      : [];
    const studioPlantMap = new Map();
    const addStudioPlants = (entries, testOnly) => {
      for (const rawEntry of entries) {
        const entry = rawEntry?.universalPackage ? { ...rawEntry, combat: hydrateUniversalPlantCombat(rawEntry, rawEntry.combat) } : rawEntry;
        if (!entry || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.id || "") ||
            typeof entry.path !== "string" || !(entry.path.startsWith("/assets/") || entry.path.startsWith("/api/studio/assets?preview=")) ||
            !entry.combat?.mode) continue;
        const variant = testOnly ? "testing" : "published";
        const plantFrameCount = Math.max(1, Number(entry.frameCount) || ((Number(entry.rows) || 1) * (Number(entry.columns) || 1)));
        const runtimeType = canonicalPlantId(entry.id);
        studioPlantMap.set(runtimeType, {
          ...entry,
          combat: hydrateUniversalPlantCombat(entry, entry.combat),
          runtimeType,
          frameCount: plantFrameCount,
          spriteSheet: Boolean(entry.spriteSheet && plantFrameCount > 1),
          testOnly,
          textureKey: "studio-plant-" + variant + "-" + entry.id,
          projectileTextureKey: "studio-projectile-" + variant + "-" + entry.id,
          fxLoadoutProjectileTextureKey: "studio-fx-loadout-projectile-" + variant + "-" + entry.id,
          stateAnimationTextureKeys: Object.fromEntries([...Object.keys(entry.stateAnimations || {}), ...(Array.isArray(entry.animationStates) ? entry.animationStates.map((state) => state.id).filter(Boolean) : [])].map((stateId) => [stateId, "studio-plant-state-" + variant + "-" + entry.id + "-" + stateId]))
        });
      }
    };
    addStudioPlants(publishedStudioPlants, false);
    addStudioPlants(testStudioPlants, true);
    if (typeof window !== "undefined") window.__farmBattleSceneCreatePhase = "register-plant-assets";
    const stagePlantDefaults = getStageDifficultyRecipe(this.stageNumber).plant;
    const stagePlantSettingsById = new Map((this.stagePlantEntries || []).map(entry => [canonicalPlantId(entry.id), entry]));
    this.studioPlants = [...studioPlantMap.values()].map(plant => {
      const stageSettings = { ...stagePlantDefaults, ...(stagePlantSettingsById.get(canonicalPlantId(plant.id)) || {}) };
      return { ...plant, combat: resolveStagePlantCombatProfile(plant.combat, stageSettings) };
    });
    for (const plant of this.studioPlants) {
      const variant = plant.testOnly ? "testing" : "published";
      plant.rigPartTextures = Object.fromEntries((plant.rigParts || []).map((part) => {
        const textureKey = "studio-rig-part-" + variant + "-" + part.id;
        if (this.textures.exists(textureKey)) this.registerStudioGridSheet(textureKey, part.rows || 1, part.columns || 1);
        return [part.id, textureKey];
      }));
    }
    const registerCharacterStateAnimations = (asset, kind) => {
      for (const [stateId, state] of [...Object.entries(asset.stateAnimations || {}), ...(Array.isArray(asset.animationStates) ? asset.animationStates.filter((item) => item?.id).map((item) => [item.id, item]) : [])]) {
        const textureKey = asset.stateAnimationTextureKeys?.[stateId];
        const frameCount = Math.max(1, Number(state.frameCount) || Number(state.rows || 1) * Number(state.columns || 1));
        const rows = Math.max(1, Number(state.rows) || 1);
        const columns = Math.max(1, Number(state.columns) || 1);
        if (!textureKey || !this.textures.exists(textureKey) || rows * columns !== frameCount || !this.registerStudioGridSheet(textureKey, rows, columns)) continue;
        const animationKey = "studio-" + kind + "-" + asset.id + "-state-" + stateId;
        if (!this.anims.exists(animationKey) && frameCount > 1) {
          this.anims.create({ key: animationKey, frames: this.anims.generateFrameNumbers(textureKey, { start: 0, end: frameCount - 1 }), frameRate: Math.max(1, Math.min(30, Number(state.fps) || 10)), repeat: stateId === "death" || state.loop === false ? 0 : -1 });
        }
      }
    };
    const registerStudioAtlasAnimations = (asset, kind) => {
      if (!asset.atlasFormat) return false;
      const keyPrefix = kind === "monster" ? "studio-monster-" + asset.id : "studio-" + asset.id;
      const texture = this.textures.exists(asset.textureKey) ? this.textures.get(asset.textureKey) : null;
      if (!texture) {
        console.warn("Studio Atlas texture is unavailable:", asset.id);
        return false;
      }
      if (asset.atlasFormat === "custom-trimmed-atlas-json" &&
          !registerStudioTrimmedAtlasFrames(texture, asset.atlasFrames)) {
        console.warn("Studio trimmed Atlas could not register its frames:", asset.id);
        return false;
      }
      const missingAtlasFrame = (asset.atlasFrames || []).find((frame) => !texture.has(String(frame.name)));
      if (missingAtlasFrame) {
        console.warn("Studio Atlas is missing an authored frame:", asset.id, missingAtlasFrame.name);
        return false;
      }
      const definitions = getStudioAtlasAnimationDefinitions(asset, asset.textureKey, keyPrefix);
      let registered = 0;
      for (const definition of definitions) {
        const missing = definition.frames.find((frame) => !texture.has(String(frame.frame)));
        if (missing) {
          console.warn("Studio Atlas animation references a missing Phaser frame:", asset.id, definition.key, missing.frame);
          continue;
        }
        if (!this.anims.exists(definition.key)) this.anims.create(definition);
        if (this.anims.exists(definition.key)) registered += 1;
      }
      return definitions.length > 0 && registered === definitions.length;
    };
    this.studioPlantsByType = Object.fromEntries(this.studioPlants.map((plant) => [plant.runtimeType || canonicalPlantId(plant.id), plant]));
    const missingStagePlantAssets = this.stagePlantEntries.filter((entry) => {
      const studioPlant = this.studioPlantsByType[canonicalPlantId(entry.id)];
      return !studioPlant || !this.textures.exists(studioPlant.textureKey);
    });
    if (missingStagePlantAssets.length) {
      const missingIds = missingStagePlantAssets.map((entry) => entry.id).join(", ");
      console.error("[BattleHUD] Stage plants are missing loaded Studio textures", {
        stage: this.stageNumber,
        plantIds: missingStagePlantAssets.map((entry) => entry.id)
      });
      if (this.isStudioHudEditorPreview && window.parent !== window) {
        window.parent.postMessage({
          type: "farm-studio-battle-scene-error",
          stage: this.stageNumber,
          phase: "plant-assets",
          message: "Stage " + this.stageNumber + " plant textures did not load: " + missingIds
        }, window.location.origin);
      }
    }
    this.stagePlantEntries = this.stagePlantEntries.filter((entry) => {
      const studioPlant = this.studioPlantsByType[canonicalPlantId(entry.id)];
      return Boolean(studioPlant && this.textures.exists(studioPlant.textureKey));
    });
    for (const plant of this.studioPlants) {
      const textureKey = plant.textureKey;
      const frameCount = Math.max(1, Number(plant.frameCount) || ((Number(plant.rows) || 1) * (Number(plant.columns) || 1)));
      plant.spriteSheet = Boolean(plant.spriteSheet && frameCount > 1);
      try {
        plant.animationProfile = createStudioAnimationProfile(plant.animationProfile, frameCount);
      } catch {
        // Older or malformed catalog entries retain a safe first-frame idle and full-sheet attack.
        plant.animationProfile = createStudioAnimationProfile(null, Math.min(100, frameCount));
      }
      plant.animationProfile = applyFxKitTimelineToAnimationProfile(plant.animationProfile, plant.fxProfile?.profile?.timeline);
      if (plant.atlasFormat) {
        plant.runtimeReady = registerStudioAtlasAnimations(plant, "plant");
      } else if (plant.spriteSheet && frameCount > 0 && this.registerStudioGridSheet(textureKey, plant.rows, plant.columns)) {
        const clips = [
          ["idle", plant.animationProfile.idle],
          ["attack", plant.animationProfile.attack]
        ];
        for (const [clipName, clip] of clips) {
          if (clip.endFrame <= clip.startFrame) continue;
          const animationKey = "studio-" + plant.id + "-" + clipName;
          if (!this.anims.exists(animationKey)) {
            this.anims.create({
              key: animationKey,
              frames: this.anims.generateFrameNumbers(textureKey, { start: clip.startFrame, end: clip.endFrame })
                .map((frame, index) => ({ ...frame, ...(clip.frameDurationsMs ? { duration: clip.frameDurationsMs[index] } : {}) })),
              frameRate: clip.fps,
              repeat: clip.loop ? -1 : 0
            });
          }
        }
      }
      registerCharacterStateAnimations(plant, "plant");
    }
    this.stagePlantEntries = this.stagePlantEntries.filter((entry) => {
      const plant = this.studioPlantsByType[canonicalPlantId(entry.id)];
      return Boolean(plant && (!plant.atlasFormat || plant.runtimeReady));
    });
    // Register each attached projectile Sprite Sheet only after Phaser has loaded
    // its image, using the independent grid saved with that projectile.
    for (const plant of this.studioPlants) {
      const projectile = plant.combat?.projectile;
      const textureKey = plant.projectileTextureKey;
      if (!projectile?.path || !this.textures.exists(textureKey)) continue;
      const frameCount = Math.max(1, Math.min(24, Number(projectile.frameCount) || 1));
      const rows = Math.max(1, Number(projectile.rows) || 1);
      const columns = Math.max(1, Number(projectile.columns) || 1);
      if (rows * columns !== frameCount) {
        projectile.frameCount = 1;
        projectile.rows = 1;
        projectile.columns = 1;
        continue;
      }
      if (frameCount > 1 && this.registerStudioGridSheet(textureKey, rows, columns)) {
        const animationKey = "studio-projectile-" + plant.id;
        if (!this.anims.exists(animationKey)) {
          this.anims.create({
            key: animationKey,
            frames: this.anims.generateFrameNumbers(textureKey, { start: 0, end: frameCount - 1 }),
            frameRate: 12,
            repeat: -1
          });
        }
      }
    }
    const publishedStudioMonsters = this.cache.json.get("studio-published-monster-catalog")?.monsters || [];
    const testStudioMonsters = this.cache.json.get("studio-test-monster-catalog")?.monsters || [];
    const studioMonsterMap = new Map();
    const addStudioMonsters = (entries, testOnly) => {
      for (const entry of entries) {
        if (!entry || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.id || "") ||
            typeof entry.path !== "string" || !(entry.path.startsWith("/assets/") || entry.path.startsWith("/api/studio/assets?preview="))) continue;
        try {
          const monsterProfile = createStudioMonsterProfile(entry.monsterProfile);
          const frameCount = Math.max(1, Number(entry.frameCount) || ((Number(entry.rows) || 1) * (Number(entry.columns) || 1)));
          const animationProfile = applyFxKitTimelineToAnimationProfile(
            createStudioAnimationProfile(entry.animationProfile, frameCount),
            entry.fxProfile?.profile?.timeline
          );
          const variant = testOnly ? "testing" : "published";
          studioMonsterMap.set(entry.id, {
            ...entry,
            frameCount,
            spriteSheet: Boolean(entry.spriteSheet && frameCount > 1),
            monsterProfile,
            animationProfile,
            monsterBehavior: normalizeMonsterBehavior(hydrateUniversalMonsterBehavior(entry, entry.monsterProductionProfile?.behavior || entry.monsterBehavior)).behavior,
            testOnly,
            textureKey: "studio-monster-" + variant + "-" + entry.id,
            fxLoadoutProjectileTextureKey: "studio-fx-loadout-projectile-" + variant + "-" + entry.id,
            projectileTextureKey: "studio-projectile-" + variant + "-" + entry.id,
            stateAnimationTextureKeys: Object.fromEntries([...Object.keys(entry.stateAnimations || {}), ...(Array.isArray(entry.animationStates) ? entry.animationStates.map((state) => state.id).filter(Boolean) : [])].map((stateId) => [stateId, "studio-monster-state-" + variant + "-" + entry.id + "-" + stateId]))
          });
        } catch (error) {
          console.warn("Skipping invalid Studio monster profile:", entry.id, error);
        }
      }
    };
    addStudioMonsters(publishedStudioMonsters, false);
    addStudioMonsters(testStudioMonsters, true);
    if (typeof window !== "undefined") window.__farmBattleSceneCreatePhase = "register-monster-assets";
    this.studioMonsters = [...studioMonsterMap.values()];
    for (const monster of this.studioMonsters) {
      const projectile = monster.combat?.projectile;
      const textureKey = monster.projectileTextureKey;
      if (!projectile?.path || !this.textures.exists(textureKey)) continue;
      const frameCount = Math.max(1, Math.min(24, Number(projectile.frameCount) || 1));
      const rows = Math.max(1, Number(projectile.rows) || 1);
      const columns = Math.max(1, Number(projectile.columns) || 1);
      if (rows * columns !== frameCount || frameCount < 2 || !this.registerStudioGridSheet(textureKey, rows, columns)) continue;
      const animationKey = "studio-monster-projectile-" + monster.id;
      if (!this.anims.exists(animationKey)) {
        this.anims.create({
          key: animationKey,
          frames: this.anims.generateFrameNumbers(textureKey, { start: 0, end: frameCount - 1 }),
          frameRate: 12,
          repeat: -1
        });
      }
    }
    for (const monster of this.studioMonsters) {
      const variant = monster.testOnly ? "testing" : "published";
      monster.rigPartTextures = Object.fromEntries((monster.rigParts || []).map((part) => {
        const textureKey = "studio-rig-part-" + variant + "-" + part.id;
        if (this.textures.exists(textureKey)) this.registerStudioGridSheet(textureKey, part.rows || 1, part.columns || 1);
        return [part.id, textureKey];
      }));
    }
    this.studioMonstersById = Object.fromEntries(this.studioMonsters.map((monster) => [monster.id, monster]));
    this.stageMonsterEntries = this.stageMonsterEntries.filter((entry) => {
      const studioMonster = this.studioMonstersById[entry.id];
      return Boolean(studioMonster?.textureKey && this.textures.exists(studioMonster.textureKey));
    });
    if (this.studioMonsterTestId) {
      const requestedMonster = this.studioMonstersById[this.studioMonsterTestId];
      if (requestedMonster?.testOnly && this.textures.exists(requestedMonster.textureKey)) {
        this.stageMonsterEntries = [{ id: requestedMonster.id, wave: 1, count: 1, enabled: true }];
      } else {
        this.studioMonsterTestId = "";
      }
    }
    for (const monster of this.studioMonsters) {
      // State sheets are independent of the character's legacy base sheet:
      // register them even when the base artwork is a single static image.
      registerCharacterStateAnimations(monster, "monster");
      if (monster.atlasFormat) {
        monster.runtimeReady = registerStudioAtlasAnimations(monster, "monster");
        continue;
      }
      if (!monster.spriteSheet || monster.frameCount <= 1 || !this.registerStudioGridSheet(monster.textureKey, monster.rows, monster.columns)) continue;
      monster.runtimeReady = true;
      for (const [clipName, clip] of [["idle", monster.animationProfile.idle], ["move", monster.animationProfile.move], ["attack", monster.animationProfile.attack]]) {
        if (clip.endFrame <= clip.startFrame) continue;
        const animationKey = "studio-monster-" + monster.id + "-" + clipName;
        if (!this.anims.exists(animationKey)) {
          this.anims.create({
            key: animationKey,
            // Use explicit frame names. This avoids Phaser deriving an index from the
            // texture's frame-name list (which also contains the full-sheet base frame).
            frames: Array.from(
              { length: clip.endFrame - clip.startFrame + 1 },
              (_, index) => ({
                key: monster.textureKey,
                frame: String(clip.startFrame + index),
                ...(clip.frameDurationsMs ? { duration: clip.frameDurationsMs[index] } : {})
              })
            ),
            frameRate: clip.fps,
            repeat: clip.loop ? -1 : 0
          });
        }
      }
    }
    this.stageMonsterEntries = this.stageMonsterEntries.filter((entry) => {
      const monster = this.studioMonstersById[entry.id];
      return Boolean(monster && (!monster.atlasFormat || monster.runtimeReady));
    });
    if (this.studioMonsterTestId && !this.studioMonstersById[this.studioMonsterTestId]?.runtimeReady) {
      this.studioMonsterTestId = "";
    }
    this.stageWaveCount = Math.max(1, ...this.stageMonsterEntries.map((entry) => Math.max(1, Number(entry.wave) || 1)));
    this.totalConfiguredMonsters = Array.from({ length: this.stageWaveCount }, (_, index) =>
      this.stageMonsterEntries.filter((entry) => Number(entry.wave || 1) === index + 1)
        .reduce((sum, entry) => sum + Math.max(1, Number(entry.count) || 1), 0)
    ).reduce((sum, count) => sum + count, 0);
    // Client-local deterministic seed for reproducible development sessions only.
    // The authoritative server must issue and retain its own seed per game session.
    const seedBuffer = new Uint32Array(1);
    if (window.crypto?.getRandomValues) window.crypto.getRandomValues(seedBuffer);
    else seedBuffer[0] = Date.now() >>> 0;
    this.simulationSeed = seedBuffer[0];
    this.simulationRandom = createSeededRandom(this.simulationSeed);
    this.combatEventLog = createCombatEventLog({ seed: this.simulationSeed, rulesVersion: "phase-one-v1" });
    this.languageChangeHandler = () => {
      this.refreshHud();
      if (this.lastMessage) this.setMessage(this.lastMessage);
      const refreshLocalized = (items) => items.forEach((item) => {
        const key = item?.getData?.("localeKey");
        if (key && item.setText) item.setText(translate(key, window.localStorage.getItem("farmVsMonsters.language") || "ar"));
        if (item?.list) refreshLocalized(item.list);
      });
      refreshLocalized(this.children.list);
    };
    window.addEventListener("farm-language-change", this.languageChangeHandler);
    this.events.once("shutdown", () => window.removeEventListener("farm-language-change", this.languageChangeHandler));
    this.energy = INITIAL_ENERGY;
    // Local combat is a playtest sandbox; unverified browser currency is disabled.
    this.coins = 0;
    this.registry.set("coins", 0);
    this.houseHealth = 100;
    this.wave = findNextConfiguredMonsterWave(this.stageMonsterEntries, 1, this.stageWaveCount) || 1;
    this.totalWaves = this.stageWaveCount;
    this.spawnedThisWave = 0;
    this.waveDefeatedMonsters = 0;
    this.waveSize = this.getStageWaveSize(this.wave);
    this.stageWaveElapsedMs = 0;
    this.stageWaveGroupProgress = this.getStageWaveEntries(this.wave).map(() => ({ spawned: 0 }));
    this.totalSpawnedMonsters = 0;
    this.totalDefeatedMonsters = 0;
    this.totalPlantsPlanted = 0;
    this.energyCollected = 0;
    this.elapsedBattleMs = 0;
    this.combatClockMs = 0;
    this.waveIntermissionMs = 0;
    this.selectedPlant = null;
    this.plants = [];
    this.seedPacketCooldowns = new Map();
    this.monsters = [];
    this.projectiles = [];
    this.monsterProjectiles = [];
    if (this.studioMonsterTestId) {
      const targetPoint = this.gridCellCenter(5, 2);
      const targetView = this.add.container(targetPoint.x, targetPoint.y).setDepth(10 + targetPoint.y / 1000);
      const targetArt = this.add.graphics();
      targetArt.fillStyle(0x5d9d4b, 1); targetArt.fillRoundedRect(-22, -24, 44, 58, 14);
      targetArt.fillStyle(0xe4c36e, 1); targetArt.fillCircle(0, -22, 23);
      targetArt.lineStyle(4, 0x315b31, 1); targetArt.strokeRoundedRect(-22, -24, 44, 58, 14);
      targetView.add(targetArt);
      const lanePoint = this.worldToLane(targetPoint);
      this.testArenaTarget = { id: "studio-monster-test-target", type: "test-dummy", col: 5, row: 2, x: targetPoint.x, y: targetPoint.y, localX: lanePoint.localX, hp: 1000000000, maxHp: 1000000000, alive: true, view: targetView };
      this.plants.push(this.testArenaTarget);
    }
    this.energyPickups = [];
    this.nextEnergyPickupId = 1;
    this.sfxCooldowns = new Map();
    this.farmerFootstepCooldownMs = 0;
    this.nextProjectileAim = "head";
    this.collectingEnergyToken = false;
    this.laneYs = Array.from({ length: LANES }, (_, row) => Array.from({ length: COLUMNS }, (_, col) => this.gridCellCenter(col, row).y).reduce((sum, y) => sum + y, 0) / COLUMNS);
    this.emergencyMode = false;
    this.hasPlantedDefender = false;
    this.facing = 1;
    this.plantingTarget = null;
    this.returnTarget = null;
    this.farmerPlanting = false;
    this.storySequenceActive = false;
    this.gameOver = false;
    const legacySoundSetting = this.registry.get("soundEnabled");
    const defaultSoundSetting = legacySoundSetting === undefined ? true : legacySoundSetting;
    if (this.registry.get("projectileSoundEnabled") === undefined) {
      this.registry.set("projectileSoundEnabled", this.readAudioPreference("projectileSoundEnabled", defaultSoundSetting));
    }
    if (this.registry.get("effectsSoundEnabled") === undefined) {
      this.registry.set("effectsSoundEnabled", this.readAudioPreference("effectsSoundEnabled", defaultSoundSetting));
    }
    if (this.registry.get("musicEnabled") === undefined) {
      this.registry.set("musicEnabled", this.readAudioPreference("musicEnabled", true));
    }
    this.projectileSoundEnabled = this.registry.get("projectileSoundEnabled");
    this.effectsSoundEnabled = this.registry.get("effectsSoundEnabled");
    this.musicEnabled = this.registry.get("musicEnabled");
    this.musicVolume = this.readAudioVolume("musicVolume", this.musicEnabled ? 70 : 0);
    this.effectsVolume = this.readAudioVolume("effectsVolume", this.effectsSoundEnabled ? 80 : 0);
    this.projectileVolume = this.readAudioVolume("projectileVolume", this.projectileSoundEnabled ? 65 : 0);
    this.musicEnabled = this.musicVolume > 0;
    this.effectsSoundEnabled = this.effectsVolume > 0;
    this.projectileSoundEnabled = this.projectileVolume > 0;
    this.musicStep = 0;
    this.musicTimer = null;
    this.audioSceneShuttingDown = false;

    if (typeof window !== "undefined") window.__farmBattleSceneCreatePhase = "create-battlefield-and-hud";
    this.drawField();
    this.createFarmBackground();
    this.drawPlantingGrid();
    if (this.studioTestType === "plant") this.createStudioTestPlant();
    this.createHud();
    createBattleHudButtons(this, translate);
    this.createCaveman();
    applyStudioBattleHudLayout(this);
    this.bindInput();
    this.events.once("shutdown", () => {
      this.audioSceneShuttingDown = true;
      this.stopBackgroundMusic();
    });
    if (typeof window !== "undefined") window.__farmBattleSceneCreatePhase = "finish-hud-and-bindings";
    this.refreshHud();
    if (this.isStudioHudEditorPreview) {
      this.messageText?.setText("");
      this.waveBanner?.setVisible(false);
    } else {
      this.setMessage(this.farmBackground
        ? "Choose a plant card, then click an empty soil cell. Pineapple, Hazelnut and Mango attack; Pumpkin blocks."
        : "Temporary farm art active. Choose a plant card, then click an empty soil cell.");
      this.showWaveAnnouncement(1);
    }
  }

  drawField() {
    // Fallback art only. When the uploaded background loads it is rendered above this layer.
    const g = this.add.graphics().setDepth(-10).setVisible(false);
    this.fallbackFieldGraphics = g;
    // No full-screen green wash behind the battlefield fallback artwork.
    g.fillStyle(0x8a603b, 1); g.fillRoundedRect(185, 115, 690, 500, 24);
    g.fillStyle(0x9c7047, 1); g.fillRoundedRect(195, 125, 670, 480, 18);

    // Keep the fallback soil as one continuous field; gameplay cells are logical only.
    g.fillStyle(0xe8d5a8, 1); g.fillRoundedRect(28, 385, 132, 150, 12);
    g.fillStyle(0x9b573c, 1); g.fillTriangle(18, 390, 94, 320, 170, 390);
    g.fillStyle(0x65452f, 1); g.fillRect(78, 465, 34, 70);
    g.fillStyle(0xf3c96d, 1); g.fillCircle(145, 345, 12);
    g.fillStyle(0xf0d6a5, 1); g.fillTriangle(145, 354, 130, 380, 160, 380);
    g.fillStyle(0x9b4d58, 1); g.fillCircle(145, 342, 15);
    g.fillStyle(0xf3c96d, 1); g.fillCircle(145, 346, 9);
    this.fallbackFieldLabels = [
      this.add.text(145, 386, translate("PRINCESS", window.localStorage.getItem("farmVsMonsters.language") || "ar"), { fontFamily: "Arial", fontSize: "10px", color: "#fff4d4", fontStyle: "bold" }).setOrigin(0.5).setData("localeKey", "PRINCESS").setVisible(false),
      this.add.text(94, 555, translate("FARMHOUSE", window.localStorage.getItem("farmVsMonsters.language") || "ar"), { fontFamily: "Arial", fontSize: "13px", color: "#fff3d4", fontStyle: "bold" }).setOrigin(0.5).setData("localeKey", "FARMHOUSE").setVisible(false),
      this.add.text(1000, 95, translate("MONSTER GATE", window.localStorage.getItem("farmVsMonsters.language") || "ar"), { fontFamily: "Arial", fontSize: "13px", color: "#563c2c", fontStyle: "bold" }).setOrigin(0.5).setData("localeKey", "MONSTER GATE").setVisible(false)
    ];
  }

  createFarmBackground() {
    const backgroundKey = this.textures.exists("stage-background") ? "stage-background" : "farm-battlefield";
    if (!this.textures.exists(backgroundKey)) {
      this.fallbackFieldGraphics?.setVisible(true);
      this.fallbackFieldLabels?.forEach(label => label.setVisible(true));
      return;
    }

    // One background owner: the image is deliberately hidden until the
    // persisted HUD layout has resolved its background (or selected this fallback).
    this.baseFarmBackgroundTexture = backgroundKey;
    this.farmBackground = this.add.image(560, 340, backgroundKey)
      .setDisplaySize(1120, 597.33).setPosition(560, 340)
      .setDepth(-5).setVisible(false);
  }

  // Piecewise-bilinear mapping over the 9 × 6 artwork control-node mesh.
  // Every cell is mapped independently, so measured intersections need not form
  // one mathematically perfect quadrilateral.
  boardPoint(u, v) {
    // Keep the mesh exact inside the board, but extrapolate beyond its outer
    // perimeter so monsters can enter from the right and approach the house.
    if (u < 0 || u > 1 || v < 0 || v > 1) {
      const tl = this.gridNodes[0][0];
      const tr = this.gridNodes[0][COLUMNS];
      const br = this.gridNodes[LANES][COLUMNS];
      const bl = this.gridNodes[LANES][0];
      return {
        x: (1-u)*(1-v)*tl.x + u*(1-v)*tr.x + u*v*br.x + (1-u)*v*bl.x,
        y: (1-u)*(1-v)*tl.y + u*(1-v)*tr.y + u*v*br.y + (1-u)*v*bl.y,
      };
    }
    const safeU = Math.min(u, 1 - Number.EPSILON);
    const safeV = Math.min(v, 1 - Number.EPSILON);
    const col = Math.min(COLUMNS - 1, Math.floor(safeU * COLUMNS));
    const row = Math.min(LANES - 1, Math.floor(safeV * LANES));
    const localU = safeU * COLUMNS - col;
    const localV = safeV * LANES - row;
    return this.interpolateCell(col, row, localU, localV);
  }

  interpolateCell(col, row, u, v) {
    const tl = this.gridNodes[row][col];
    const tr = this.gridNodes[row][col + 1];
    const br = this.gridNodes[row + 1][col + 1];
    const bl = this.gridNodes[row + 1][col];
    return {
      x: (1-u)*(1-v)*tl.x + u*(1-v)*tr.x + u*v*br.x + (1-u)*v*bl.x,
      y: (1-u)*(1-v)*tl.y + u*(1-v)*tr.y + u*v*br.y + (1-u)*v*bl.y,
    };
  }

  cellPolygon(col, row) {
    return gridCellPolygon(this.gridNodes, col, row);
  }

  pointInPolygon(x, y, polygon) {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
      const a = polygon[i];
      const b = polygon[j];
      const crosses = ((a.y > y) !== (b.y > y)) &&
        (x < ((b.x - a.x) * (y - a.y)) / ((b.y - a.y) || 0.000001) + a.x);
      if (crosses) inside = !inside;
    }
    return inside;
  }

  boardCoordinates(x, y) {
    // Find the actual cell first, then invert only that cell's bilinear transform.
    for (let row = 0; row < LANES; row += 1) {
      for (let col = 0; col < COLUMNS; col += 1) {
        const polygon = this.cellPolygon(col, row);
        if (!this.pointInPolygon(x, y, polygon)) continue;
        let u = 0.5;
        let v = 0.5;
        for (let i = 0; i < 10; i += 1) {
          const p = this.interpolateCell(col, row, u, v);
          const pu = this.interpolateCell(col, row, u + 0.001, v);
          const pv = this.interpolateCell(col, row, u, v + 0.001);
          const ax = (pu.x - p.x) / 0.001;
          const ay = (pu.y - p.y) / 0.001;
          const bx = (pv.x - p.x) / 0.001;
          const by = (pv.y - p.y) / 0.001;
          const ex = x - p.x;
          const ey = y - p.y;
          const det = ax * by - bx * ay;
          if (Math.abs(det) < 0.0001) break;
          u += (ex * by - ey * bx) / det;
          v += (ey * ax - ex * ay) / det;
        }
        return { u: (col + u) / COLUMNS, v: (row + v) / LANES, inside: true };
      }
    }

    // Outside-board coordinates are still needed for monster approach/departure.
    // Use the outer mesh boundary as a stable extrapolation for lane movement only.
    const tl = this.gridNodes[0][0];
    const tr = this.gridNodes[0][COLUMNS];
    const br = this.gridNodes[LANES][COLUMNS];
    const bl = this.gridNodes[LANES][0];
    let u = (x - bl.x) / (br.x - bl.x || 1);
    let v = (y - tl.y) / (bl.y - tl.y || 1);
    for (let i = 0; i < 10; i += 1) {
      const p = {
        x: (1-u)*(1-v)*tl.x + u*(1-v)*tr.x + u*v*br.x + (1-u)*v*bl.x,
        y: (1-u)*(1-v)*tl.y + u*(1-v)*tr.y + u*v*br.y + (1-u)*v*bl.y,
      };
      const pu = {
        x: (1-(u+0.001))*(1-v)*tl.x + (u+0.001)*(1-v)*tr.x + (u+0.001)*v*br.x + (1-(u+0.001))*v*bl.x,
        y: (1-(u+0.001))*(1-v)*tl.y + (u+0.001)*(1-v)*tr.y + (u+0.001)*v*br.y + (1-(u+0.001))*v*bl.y,
      };
      const pv = {
        x: (1-u)*(1-(v+0.001))*tl.x + u*(1-(v+0.001))*tr.x + u*(v+0.001)*br.x + (1-u)*(v+0.001)*bl.x,
        y: (1-u)*(1-(v+0.001))*tl.y + u*(1-(v+0.001))*tr.y + u*(v+0.001)*br.y + (1-u)*(v+0.001)*bl.y,
      };
      const ax = (pu.x - p.x) / 0.001, ay = (pu.y - p.y) / 0.001;
      const bx = (pv.x - p.x) / 0.001, by = (pv.y - p.y) / 0.001;
      const ex = x - p.x, ey = y - p.y;
      const det = ax * by - bx * ay;
      if (Math.abs(det) < 0.0001) break;
      u += (ex * by - ey * bx) / det;
      v += (ey * ax - ex * ay) / det;
    }
    return { u, v, inside: false };
  }

  resolveCombatGridCell(x, y, previousCell = null) {
    return resolveGridCellFromBoardCoordinates(
      this.boardCoordinates(x, y),
      COLUMNS,
      LANES,
      previousCell
    );
  }

  gridToWorld(col, row, offsetX = 0, offsetY = 0) {
    const topLeft = this.gridNodes[row][col];
    const topRight = this.gridNodes[row][col + 1];
    const bottomLeft = this.gridNodes[row + 1][col];
    const cellWidth = Math.hypot(topRight.x - topLeft.x, topRight.y - topLeft.y) || 1;
    const cellHeight = Math.hypot(bottomLeft.x - topLeft.x, bottomLeft.y - topLeft.y) || 1;
    return this.interpolateCell(
      col,
      row,
      PhaserMath.Clamp(offsetX / cellWidth, 0, 1),
      PhaserMath.Clamp(offsetY / cellHeight, 0, 1),
    );
  }

  gridCellCenter(col, row) {
    return getGridCellCenter(this.gridNodes, col, row);
  }

  plantingCellCenter(col, row) {
    const center = this.gridCellCenter(col, row);
    // Raise only planting anchors in the top three rows; keep lane geometry
    // and monster movement on the original calibrated polygon centers.
    return { x: center.x, y: center.y - (row < 3 ? 5 : 0) };
  }

  worldToGrid(x, y) {
    for (let row = 0; row < LANES; row += 1) {
      for (let col = 0; col < COLUMNS; col += 1) {
        if (this.pointInPolygon(x, y, this.cellPolygon(col, row))) return { col, row };
      }
    }
    return { col: -1, row: -1 };
  }

  lanePoint(localX, row) {
    // localX is a logical board coordinate: each column keeps its identity
    // while the actual cell-centroid positions may be irregular. Interpolate
    // between adjacent real centroids rather than assuming equal screen widths.
    const safeRow = PhaserMath.Clamp(Math.floor(row), 0, LANES - 1);
    const u = (localX + this.gridWidth / 2) / this.gridWidth;
    const centerIndex = u * COLUMNS - 0.5;
    const leftCol = Math.floor(centerIndex);
    const aCol = PhaserMath.Clamp(leftCol, 0, COLUMNS - 2);
    const bCol = aCol + 1;
    const blend = centerIndex - aCol;
    const a = this.gridCellCenter(aCol, safeRow);
    const b = this.gridCellCenter(bCol, safeRow);
    return {
      x: PhaserMath.Linear(a.x, b.x, blend),
      y: PhaserMath.Linear(a.y, b.y, blend),
    };
  }

  monsterLanePoint(localX, row) {
    // lanePoint already interpolates through the calibrated polygon centroids.
    // Adding another half-cell offset here moves Atlas monsters and their
    // projectiles onto the lower grid edge instead of the center of the lane.
    return this.lanePoint(localX, row);
  }

  worldToLane(point) {
    const { u, v } = this.boardCoordinates(point.x, point.y);
    return {
      localX: u * this.gridWidth - this.gridWidth / 2,
      localY: v * this.gridHeight - this.gridHeight / 2,
    };
  }


  drawPlantingGrid() {
    // The calibrated mesh is an editor-only alignment aid. Gameplay uses its
    // geometry for placement and combat calculations but never renders the lines.
    const wasVisible = this.plantingGrid?.active ? this.plantingGrid.visible : false;
    if (this.plantingGrid?.active) this.plantingGrid.clear();
    else {
      this.plantingGrid = this.add.graphics().setDepth(9.6).setVisible(false);
    }
    this.plantingGrid.setDepth(9.6).setVisible(this.isStudioHudEditorPreview && wasVisible);
    // Strong cell fills mask the old, baked-in soil seams in the background image.
    // Every visible cell is therefore bounded by the current stage control points.
    for (let row = 0; row < LANES; row += 1) {
      for (let col = 0; col < COLUMNS; col += 1) {
        const polygon = this.cellPolygon(col, row);
        this.plantingGrid.fillStyle((row + col) % 2 === 0 ? 0x285b24 : 0x39752b, 0.82);
        this.plantingGrid.fillPoints(polygon, true);
      }
    }
    this.plantingGrid.lineStyle(3.2, 0xc8ff68, 0.98);
    for (let row = 0; row <= LANES; row += 1) {
      for (let col = 0; col < COLUMNS; col += 1) {
        const start = this.gridNodes[row][col];
        const end = this.gridNodes[row][col + 1];
        this.plantingGrid.lineBetween(start.x, start.y, end.x, end.y);
      }
    }
    for (let col = 0; col <= COLUMNS; col += 1) {
      for (let row = 0; row < LANES; row += 1) {
        const start = this.gridNodes[row][col];
        const end = this.gridNodes[row + 1][col];
        this.plantingGrid.lineBetween(start.x, start.y, end.x, end.y);
      }
    }
    if (!this.plantingPreview?.active) this.plantingPreview = this.add.graphics().setDepth(9.7);
    if (this.isStudioHudEditorPreview) this.plantingPreview.setVisible(false);
    this.plantingPreviewCell = null;
  }

  updatePlantingPreview(pointer) {
    if (!this.plantingPreview?.active) return;
    this.plantingPreview.clear();
    this.plantPlacementGhost?.setVisible(false);
    this.plantingPreviewCell = null;
    if (
      !pointer ||
      this.gameOver ||
      this.isPaused ||
      this.collectionMenuOpen ||
      this.inventoryOpen ||
      this.storySequenceActive
    ) return;

    const { col, row } = this.worldToGrid(pointer.x, pointer.y);
    if (col < 0 || row < 0 || col >= COLUMNS || row >= LANES) return;
    const polygon = this.cellPolygon(col, row);
    const occupied = this.plants.some((plant) => plant.alive && plant.col === col && plant.row === row);
    const hasSelection = Boolean(this.selectedPlant);
    const studioPlant = hasSelection ? this.studioPlantsByType?.[this.selectedPlant] || null : null;
    const config = studioPlant ? { cost: Number(studioPlant.combat?.energyCost) || 0 } : null;
    const canPlant = Boolean(
      hasSelection &&
      !occupied &&
      config &&
      !this.gameOver &&
      !this.isPaused &&
      !this.collectionMenuOpen &&
      !this.inventoryOpen &&
      !this.storySequenceActive &&
      !this.plantingTarget &&
      !this.returnTarget &&
      !this.farmerPlanting &&
      this.getSeedPacketCooldownRemaining(this.selectedPlant) <= 0 &&
      this.energy >= config.cost
    );
    const fill = hasSelection ? (canPlant ? 0x78ed63 : 0xe45b4f) : 0xf3c66b;
    const stroke = hasSelection ? (canPlant ? 0xd8ffc0 : 0xffaaa0) : 0xffedb2;

    this.plantingPreview.fillStyle(fill, hasSelection ? 0.22 : occupied ? 0.18 : 0.07);
    this.plantingPreview.fillPoints(polygon, true);
    this.plantingPreview.lineStyle(hasSelection ? 4 : 2, stroke, hasSelection ? 0.98 : 0.58);
    this.plantingPreview.strokePoints(polygon, true);

    // A translucent copy of the selected plant follows the target cell. It is
    // visual-only: placement and all validity checks still use the real grid rules.
    if (hasSelection && studioPlant?.textureKey && this.textures.exists(studioPlant.textureKey)) {
      const frameName = Array.isArray(studioPlant.atlasFrames) && studioPlant.atlasFrames.length
        ? getStudioAtlasFrameName(studioPlant, Number(studioPlant.animationProfile?.idle?.startFrame ?? 0))
        : undefined;
      const ghostKey = studioPlant.textureKey + ":" + String(frameName ?? "default");
      if (this.plantPlacementGhostKey !== ghostKey || !this.plantPlacementGhost?.active) {
        this.plantPlacementGhost?.destroy();
        this.plantPlacementGhost = this.add.sprite(0, 0, studioPlant.textureKey, frameName)
          .setOrigin(0.5, 1).setDepth(9.75).setAlpha(0.58);
        this.plantPlacementGhostKey = ghostKey;
      }
      const center = this.plantingCellCenter(col, row);
      const bounds = polygon.reduce((acc, point) => ({
        minX: Math.min(acc.minX, point.x), maxX: Math.max(acc.maxX, point.x),
        minY: Math.min(acc.minY, point.y), maxY: Math.max(acc.maxY, point.y)
      }), { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });
      const targetWidth = Math.max(24, (bounds.maxX - bounds.minX) * 0.72);
      const targetHeight = Math.max(30, (bounds.maxY - bounds.minY) * 0.82);
      this.plantPlacementGhost.setPosition(center.x, center.y + targetHeight * 0.36)
        .setDisplaySize(targetWidth, targetHeight)
        .setTint(canPlant ? 0xbaff9a : 0xff8e82)
        .setVisible(true);
    } else {
      this.plantPlacementGhost?.setVisible(false);
    }
    this.plantingPreviewCell = { col, row, occupied, canPlant, hasSelection };
  }

  createHud() {
    // HUD artwork is intentionally absent. A stage-specific decorative image
    // will be supplied separately; live gameplay values remain plain text.
    const barY = 30;
    this.energyValueText = this.add.text(82, barY, String(this.energy), {
      fontFamily: "Arial", fontSize: "18px", color: "#ffffff", fontStyle: "bold",
      resolution: 2, align: "center"
    }).setOrigin(0.5).setDepth(44);
    const counters = [
      { x: 214, width: 88 }, { x: 310, width: 88 },
      { x: 406, width: 88 }, { x: 510, width: 96 }
    ];
    this.hudCounterFrames = [];
    this.hudCounterHighlights = [];
    this.hudLabelTexts = [];
    this.hudValueTexts = counters.map(counter => this.add.text(counter.x, barY, "0", {
      fontFamily: "Arial", fontSize: "14px", color: "#ffffff", fontStyle: "bold",
      resolution: 2, align: "center"
    }).setOrigin(0.5).setDepth(44));
    // The progress bar is generated at runtime. Stage-specific artwork stays
    // independent and can be placed behind it as a custom HUD image.
    this.waveProgressFrameBounds = { x: 560, y: 82, width: 620, height: 30 };
    this.waveProgressGraphics = this.add.graphics().setDepth(47).setScrollFactor(0);
    this.waveProgressFrame = null;
    this.waveProgressTrack = null;
    this.waveProgressFill = null;
    this.waveProgressMarker = null;
    this.waveProgressLabel = this.add.text(680, barY, "0/2", {
      fontFamily: "Arial", fontSize: "14px", color: "#ffffff", fontStyle: "bold", resolution: 2
    }).setOrigin(0.5).setDepth(46);
    this.waveIcon = null;
    this.waveBadge = null;
    this.waveNumberLabel = null;
    this.waveText = this.add.text(890, barY, "1/5", {
      fontFamily: "Arial", fontSize: "14px", color: "#ffffff", fontStyle: "bold",
      resolution: 2, align: "center"
    }).setOrigin(0.5).setDepth(45);
    this.waveBanner = this.add.container(560, 150).setDepth(52).setAlpha(0).setVisible(false);
    this.waveBannerTitle = this.add.text(0, -13, "WAVE 1", {
      fontFamily: "Arial", fontSize: "25px", color: "#ffffff", fontStyle: "bold", resolution: 2
    }).setOrigin(0.5);
    this.waveBannerSubtitle = this.add.text(0, 19, "GET READY!", {
      fontFamily: "Arial", fontSize: "13px", color: "#ffffff", fontStyle: "bold", resolution: 2
    }).setOrigin(0.5);
    this.waveBanner.add([this.waveBannerTitle, this.waveBannerSubtitle]);
    // Build the seed bank from the player's pre-battle loadout.
    const plantOptions = [];
    for (const studioPlant of this.studioPlants || []) {
      plantOptions.push({
        type: studioPlant.runtimeType || canonicalPlantId(studioPlant.id),
        title: String(studioPlant.name || studioPlant.id).toUpperCase().slice(0, 18),
        cost: studioPlant.combat.energyCost,
        image: studioPlant.textureKey,
        studioPlant
      });
    }
    let selectedTypes = [];
    if (this.isStudioPlaytest || this.isStudioHudEditorPreview) {
      const availableTypes = new Set(plantOptions.map((plant) => plant.type));
      if (this.isStudioHudEditorPreview) {
        // The editor must show every plant assigned to this stage, independent
        // of the player's saved loadout, so its cards are real and editable.
        const editorStageTypes = this.stagePlantRosterConfigured
          ? this.stagePlantEntries
              .filter((entry) => entry.unlocked !== false && entry.visible !== false && entry.enabled !== false)
              .map((entry) => canonicalPlantId(entry.id))
              .filter((type) => availableTypes.has(type))
          : [...availableTypes];
        selectedTypes = [...new Set(editorStageTypes)].slice(0, MAX_SEED_PACKETS);
      } else if (this.studioTestType === "plant") {
        const target = this.studioPlantsByType?.[canonicalPlantId(this.studioTestId)];
        const targetType = target?.runtimeType || (target ? canonicalPlantId(target.id) : "");
        selectedTypes = targetType && availableTypes.has(targetType) ? [targetType] : [];
      } else if (this.studioTestType === "monster") {
        selectedTypes = [];
      } else if (this.stagePlantRosterConfigured) {
        const requestedStageSelection = new URLSearchParams(window.location.search).get("studioStageSelection");
        const requestedTypes = requestedStageSelection === null
          ? null
          : requestedStageSelection.split(",").map((id) => canonicalPlantId(id)).filter(Boolean);
        const stageTypes = this.stagePlantEntries
          .filter((entry) => entry.unlocked !== false)
          .map((entry) => canonicalPlantId(entry.id));
        const selectedStageTypes = requestedTypes || stageTypes;
        selectedTypes = [...new Set(selectedStageTypes.filter((type) => stageTypes.includes(type) && availableTypes.has(type)))].slice(0, MAX_SEED_PACKETS);
      } else {
        selectedTypes = plantOptions
          .filter((plant) => plant.studioPlant?.testOnly)
          .map((plant) => plant.type)
          .slice(0, MAX_SEED_PACKETS);
      }
    } else {
      try {
        const unlocked = new Set([...loadUnlockedPlantIds(window.localStorage), ...(this.studioPlants || []).map((plant) => plant.runtimeType || canonicalPlantId(plant.id))]);
        const stageAllowedTypes = this.stagePlantRosterConfigured
          ? new Set(this.stagePlantEntries.filter(entry => entry.unlocked !== false).map((entry) => canonicalPlantId(entry.id)))
          : null;
        const availableTypes = new Set(plantOptions.map((plant) => plant.type).filter((type) =>
          stageAllowedTypes
            ? stageAllowedTypes.has(type)
            : unlocked.has(type)
        ));
        const stageLoadoutKey = "farmVsMonsters.selectedPlants.stage." + this.stageNumber;
        const savedStageLoadout = window.localStorage.getItem(stageLoadoutKey);
        const saved = JSON.parse(savedStageLoadout || (this.stagePlantRosterConfigured ? "null" : window.localStorage.getItem("farmVsMonsters.selectedPlants") || "null"));
        const savedPlantTypes = Array.isArray(saved) ? saved.map(canonicalPlantId) : null;
        if (this.stagePlantRosterConfigured) {
          const requestedLoadout = savedPlantTypes || [...availableTypes];
          selectedTypes = [...new Set(requestedLoadout.filter((type) => availableTypes.has(type)))].slice(0, MAX_SEED_PACKETS);
        } else {
          const testingTypes = (this.studioPlants || [])
            .filter((plant) => plant.testOnly)
            .map((plant) => plant.runtimeType || canonicalPlantId(plant.id))
            .filter((type) => availableTypes.has(type));
          const preferredLoadout = [...testingTypes, ...(savedPlantTypes || [])]
            .filter((type) => availableTypes.has(type));
          selectedTypes = normalizeSeedLoadout(preferredLoadout, [...availableTypes], [...availableTypes]);
        }
      } catch {
        selectedTypes = this.stagePlantRosterConfigured
          ? this.stagePlantEntries.filter(entry => entry.unlocked !== false).map((entry) => canonicalPlantId(entry.id)).slice(0, MAX_SEED_PACKETS)
          : [];
      }
    }
    this.plantCardsByType = {};
    const selectedPlantOptions = plantOptions.filter((plant) => selectedTypes.includes(plant.type));
    const packetGap = 92;
    if (selectedPlantOptions.length > 0) {
      // Plant cards remain independent interactive HUD elements; no shared tray panel is rendered.
      const fittedPacketGap = Math.min(packetGap, 440 / Math.max(1, selectedPlantOptions.length - 1));
      const packetStartX = 560 - ((selectedPlantOptions.length - 1) * fittedPacketGap) / 2;
      selectedPlantOptions.forEach((plant, index) => {
        this.plantCardsByType[plant.type] = this.createPlantCard(
          packetStartX + index * fittedPacketGap,
          plant.title,
          String(plant.cost),
          plant.type,
          null,
          plant.image,
          SEED_PACKET_ROW_Y
        );
      });
    }

    this.messageText = this.add.text(560, 574, "", {
      fontFamily: "Arial", fontSize: "18px", color: "#ffffff", fontStyle: "bold",
      align: "center", wordWrap: { width: 620, useAdvancedWrap: true }, resolution: 2
    }).setOrigin(0.5, 1).setDepth(52);
    const instructionLocale = document.documentElement.lang === "ar" || document.documentElement.lang === "en"
      ? document.documentElement.lang
      : window.localStorage.getItem("farmVsMonsters.language") || "ar";
    this.battleInstructionHint = this.add.text(
      560,
      646,
      instructionLocale === "ar"
        ? "١ اختر بطاقة نبتة  •  ٢ اختر خلية فارغة  •  ٣ اجمع الطاقة  •  ٤ احمِ المزرعة"
        : "1 Choose a plant  •  2 Select an empty cell  •  3 Collect energy  •  4 Defend the farm",
      {
        fontFamily: "Arial", fontSize: "12px", color: "#ffffff", fontStyle: "bold",
        resolution: 2, align: "center"
      }
    ).setOrigin(0.5).setDepth(52);
    if (this.isStudioHudEditorPreview) {
      // Keep the live arena uncluttered while positioning HUD elements.
      this.messageText.setVisible(false);
      this.battleInstructionHint.setVisible(false);
    }
  }

  measureSeedCardIconBounds(texture, frame) {
    const cacheKey = texture.key + ":" + frame.name;
    this.seedCardIconMetrics ||= new Map();
    const cached = this.seedCardIconMetrics.get(cacheKey);
    if (cached) return cached;

    try {
      const sourceImage = texture.getSourceImage();
      const width = Math.max(1, Number(frame.cutWidth || frame.width) || 1);
      const height = Math.max(1, Number(frame.cutHeight || frame.height) || 1);
      const sourceX = Number.isFinite(frame.cutX) ? frame.cutX : frame.x;
      const sourceY = Number.isFinite(frame.cutY) ? frame.cutY : frame.y;
      const canvas = this.seedCardMetricsCanvas ||= document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context || !sourceImage) return null;
      context.clearRect(0, 0, width, height);
      context.drawImage(sourceImage, sourceX, sourceY, width, height, 0, 0, width, height);
      const pixels = context.getImageData(0, 0, width, height).data;
      let minX = width;
      let minY = height;
      let maxX = -1;
      let maxY = -1;
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          if (pixels[(y * width + x) * 4 + 3] <= 16) continue;
          minX = Math.min(minX, x);
          minY = Math.min(minY, y);
          maxX = Math.max(maxX, x);
          maxY = Math.max(maxY, y);
        }
      }
      if (maxX < minX || maxY < minY) return null;
      const bounds = {
        minX, minY, maxX, maxY,
        width: maxX - minX + 1,
        height: maxY - minY + 1
      };
      this.seedCardIconMetrics.set(cacheKey, bounds);
      return bounds;
    } catch {
      // If pixel access is unavailable, the caller falls back to frame bounds.
      return null;
    }
  }

  createPlantCard(x, title, costLabel, type, drawIcon, imageKey = null, y = 619, locked = false) {
    // Keep seed cards above the planting mesh but below all depth-sorted battlefield actors.
    const card = this.add.container(x, y).setDepth(9.8);
    let icon;
    if (imageKey && this.textures.exists(imageKey)) {
      const studioPlant = this.studioPlantsByType?.[type];
      const hasAtlasFrames = Boolean(Array.isArray(studioPlant?.atlasFrames) && studioPlant.atlasFrames.length);
      const hasSpriteSheet = Boolean(studioPlant?.spriteSheet && studioPlant.frameCount > 1);
      const hasFrames = hasAtlasFrames || hasSpriteSheet;
      const frameName = hasFrames
        ? getStudioAtlasFrameName(studioPlant, Number(studioPlant.animationProfile?.idle?.startFrame ?? 0))
        : undefined;
      const frame = this.textures.getFrame(imageKey, frameName);
      const frameWidth = Math.max(1, Number(frame.cutWidth || frame.width) || 1);
      const frameHeight = Math.max(1, Number(frame.cutHeight || frame.height) || 1);
      const visibleBounds = this.measureSeedCardIconBounds(this.textures.get(imageKey), frame) || {
        minX: 0, minY: 0, maxX: frameWidth - 1, maxY: frameHeight - 1,
        width: frameWidth, height: frameHeight
      };
      const iconLayout = calculateSeedCardIconLayout(frame, visibleBounds);
      icon = hasFrames
        ? this.add.sprite(0, 0, imageKey, frameName)
        : this.add.image(0, 0, imageKey);
      // Center the visible plant pixels, not the often off-center source frame.
      // One uniform zoom preserves the original aspect ratio and normalizes
      // the visible silhouette to 97% of the card's plant display area.
      icon.setOrigin(iconLayout.originX, iconLayout.originY)
        .setPosition(0, 0)
        .setScale(iconLayout.scale);
    } else {
      icon = this.add.graphics();
      if (drawIcon) drawIcon(icon);
    }
    const baseIconScaleX = Number(icon.scaleX) || 1;
    const baseIconScaleY = Number(icon.scaleY) || 1;
    const cost = this.add.text(0, 52.5, locked ? "—" : String(costLabel), {
      fontFamily: "Arial", fontSize: "13px", color: "#ffffff", fontStyle: "bold",
      resolution: 2, align: "center"
    }).setOrigin(0.5);
    const cooldownLabel = this.add.text(0, 0, "", {
      fontFamily: "Arial", fontSize: "22px", color: "#ffffff", fontStyle: "bold", resolution: 2
    }).setOrigin(0.5).setVisible(false);
    const selectionBadge = this.add.circle(35, -45, 12, 0x239b42, 1)
      .setStrokeStyle(2, 0xeaffd7, 1).setVisible(false);
    const selectionCheck = this.add.text(35, -45, "✓", {
      fontFamily: "Arial", fontSize: "17px", color: "#ffffff", fontStyle: "bold",
      stroke: "#145b2b", strokeThickness: 2, resolution: 2
    }).setOrigin(0.5).setVisible(false);
    card.setData("cooldownLabel", cooldownLabel);
    card.setData("selectionBadge", selectionBadge);
    card.setData("selectionCheck", selectionCheck);
    const panel = this.add.zone(0, 0, 88, 112).setInteractive({ useHandCursor: true });
    panel.setData("cooldownLabel", cooldownLabel);
    card.add([panel, icon, cost, cooldownLabel, selectionBadge, selectionCheck]);
    card.setData("plantArtwork", icon).setData("plantCost", cost);

    // Hover feedback is transient; selecting a seed packet never paints a green frame.
    panel.on("pointerover", () => {
      icon.setScale(baseIconScaleX * 1.08, baseIconScaleY * 1.08);
      cost.setColor("#d9ffbd");
    });
    panel.on("pointerout", () => {
      icon.setScale(baseIconScaleX, baseIconScaleY);
      cost.setColor("#ffffff");
    });

    panel.on("pointerdown", () => {
      if (this.gameOver) return;
      if (locked) { this.setMessage(title + " is coming soon. Its combat ability is not ready yet."); return; }
      if (this.getSeedPacketCooldownRemaining(type) > 0) { this.setMessage("This seed packet is recharging. Wait for it to recover."); return; }
      this.selectedPlant = type;
      this.refreshPlantCardSelection();
      this.setMessage((this.studioPlantsByType?.[type]?.name || "Plant") + " selected."); this.refreshHud();
    });
    return card;
  }

  refreshPlantCardSelection() {
    Object.entries(this.plantCardsByType || {}).forEach(([plantType, plantCard]) => {
      const selected = plantType === this.selectedPlant;
      plantCard.getData("selectionBadge")?.setVisible(selected);
      plantCard.getData("selectionCheck")?.setVisible(selected);
      plantCard.setAlpha(1);
    });
    if (!this.selectedPlant) {
      this.plantingPreview?.clear?.();
      this.plantingPreviewCell = null;
      this.plantPlacementGhost?.setVisible(false);
    }
  }

  createCaveman() {
    this.farmerWantsToRun = false;
    this.caveman = this.add.container(220, this.laneYs[2]).setDepth(10 + this.laneYs[2] / 1000);
    this.farmerTargetDisplayHeight = REFERENCE_CELL_SIZE * CHARACTER_CELL_OCCUPANCY * getLanePerspectiveScale(this.laneYs, 2);
    this.addGroundContactShadow(this.caveman, 92, 20, 0.18);

    if (this.textures.exists("farmer-idle") && this.createFarmerAnimations()) {
      // The sheets have different cell sizes and transparent padding.
      // Measure visible alpha bounds per frame so every action keeps the
      // same visible body height and the feet stay attached to the world anchor.
      this.cavemanVisual = this.add.sprite(0, 0, "farmer-idle", 0)
        .setOrigin(0.5, 1)
        .setScale(0.63 * (this.stageFarmerScaleMultiplier || 1))
        .setFlipX(this.stageFarmerFlipX === true);
      this.farmerFrameMetrics = new Map();
      this.cavemanVisual.on("animationstart", () => this.normalizeFarmerFrame());
      this.cavemanVisual.on("animationupdate", () => this.normalizeFarmerFrame());
      this.caveman.add(this.cavemanVisual);
      this.normalizeFarmerFrame();
      this.cavemanVisual.play("farmer-idle");
      this.createStoryFarmerAnimations();
    } else {
    const body = this.add.graphics();

    // A recognizable stone-age villager: shaggy hide tunic, bone details,
    // leather belt, tousled hair and a wooden club with a chipped stone head.
    body.fillStyle(0x3b2619, 0.95);
    body.fillEllipse(0, 17, 46, 59);
    body.fillStyle(0x9b6038, 1);
    body.fillPoints([
      { x: -18, y: -7 }, { x: 17, y: -8 }, { x: 24, y: 30 },
      { x: 14, y: 42 }, { x: 6, y: 31 }, { x: -3, y: 44 },
      { x: -13, y: 30 }, { x: -24, y: 39 }
    ], true);
    body.fillStyle(0x70452a, 1);
    body.fillTriangle(-20, 22, -9, 40, -25, 37);
    body.fillTriangle(7, 28, 20, 43, 14, 24);
    body.fillStyle(0xe7ad75, 1);
    body.fillCircle(0, -18, 22);
    body.fillStyle(0x4a2d1b, 1);
    body.fillEllipse(0, -34, 38, 17);
    body.fillTriangle(-17, -35, -7, -49, -3, -31);
    body.fillTriangle(-3, -36, 8, -51, 12, -30);
    body.fillTriangle(8, -34, 22, -43, 18, -25);
    body.fillStyle(0x2b211c, 1);
    body.fillEllipse(-8, -19, 5, 7);
    body.fillEllipse(8, -19, 5, 7);
    body.fillStyle(0xf4dfb3, 1);
    body.fillCircle(-8, -20, 1.8); body.fillCircle(8, -20, 1.8);
    body.lineStyle(2, 0x754326, 1);
    body.beginPath(); body.arc(0, -10, 7, 0.2, Math.PI - 0.2); body.strokePath();
    body.lineStyle(3, 0xf0d9a7, 1);
    body.lineBetween(-13, -2, -5, 5); body.lineBetween(-5, 5, 4, -1);
    body.fillStyle(0x49301d, 1);
    body.fillRoundedRect(-20, 12, 40, 7, 3);
    body.fillStyle(0xe6d3a6, 1);
    body.fillTriangle(-13, 9, -8, 17, -3, 9);
    body.fillTriangle(3, 9, 8, 17, 13, 9);
    body.lineStyle(8, 0x9b6038, 1);
    body.lineBetween(15, 0, 30, -17);
    body.lineStyle(9, 0x704321, 1);
    body.lineBetween(27, -20, 43, -34);
    body.fillStyle(0x8b8b75, 1);
    body.fillPoints([{x:37,y:-41},{x:48,y:-38},{x:52,y:-28},{x:43,y:-23},{x:34,y:-30}], true);
    body.lineStyle(2, 0x4a493d, 1);
    body.lineBetween(40, -35, 49, -31);
    this.caveman.add(body);
    }

  }

  measureFarmerFrameBounds(texture, frame) {
    const cacheKey = texture.key + ":" + frame.name;
    const cached = this.farmerFrameMetrics?.get(cacheKey);
    if (cached) return cached;

    try {
      const sourceImage = texture.getSourceImage();
      const canvas = this.farmerMetricsCanvas ||= document.createElement("canvas");
      canvas.width = frame.width;
      canvas.height = frame.height;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context || !sourceImage) return null;

      const sourceX = Number.isFinite(frame.cutX) ? frame.cutX : frame.x;
      const sourceY = Number.isFinite(frame.cutY) ? frame.cutY : frame.y;
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(
        sourceImage,
        sourceX, sourceY, frame.width, frame.height,
        0, 0, frame.width, frame.height
      );
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      let minX = canvas.width;
      let minY = canvas.height;
      let maxX = -1;
      let maxY = -1;

      for (let y = 0; y < canvas.height; y += 1) {
        for (let x = 0; x < canvas.width; x += 1) {
          if (pixels[(y * canvas.width + x) * 4 + 3] <= 16) continue;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }

      if (maxX < minX || maxY < minY) return null;
      const bounds = {
        minX, minY, maxX, maxY,
        width: maxX - minX + 1,
        height: maxY - minY + 1
      };
      this.farmerFrameMetrics.set(cacheKey, bounds);
      return bounds;
    } catch {
      // Keep the game playable if canvas pixel reads are unavailable.
      return null;
    }
  }

  normalizeFarmerFrame() {
    const sprite = this.cavemanVisual;
    if (!sprite || !sprite.active || !sprite.frame) return;

    const texture = sprite.texture;
    const textureKey = texture.key;
    const frame = sprite.frame;
    const currentKey = textureKey + ":" + frame.name;
    let bounds = this.farmerFrameMetrics?.get(currentKey);

    if (!bounds) {
      bounds = this.measureFarmerFrameBounds(texture, frame);
    }
    if (!bounds) {
      const fallbackScale = resolveFarmerSheetScale(this.farmerTargetDisplayHeight, [frame.height]);
      sprite.setOrigin(0.5, 1).setScale(fallbackScale || 0.63);
      return;
    }

    // Measure every pose once and scale each action sheet from its tallest
    // visible pose, not whichever frame happened to play first.
    this.farmerTextureReferenceHeights ||= new Map();
    let referenceHeight = this.farmerTextureReferenceHeights.get(textureKey);
    if (!Number.isFinite(referenceHeight)) {
      const frameEntries = Object.entries(texture.frames || {})
        .filter(([name]) => name !== "__BASE")
        .map(([, candidate]) => candidate);
      const frameHeights = frameEntries
        .map((candidate) => this.measureFarmerFrameBounds(texture, candidate)?.height)
        .filter((height) => Number.isFinite(height) && height > 0);
      referenceHeight = getFarmerSheetReferenceHeight(frameHeights);
      if (!referenceHeight) {
        const fallbackScale = resolveFarmerSheetScale(this.farmerTargetDisplayHeight, [frame.height]);
        sprite.setOrigin(0.5, 1).setScale(fallbackScale || 0.63);
        return;
      }
      this.farmerTextureReferenceHeights.set(textureKey, referenceHeight);
    }

    // The battlefield cell establishes one world-space body height for all
    // farmer action sheets; the idle sheet still supplies the shared pose reference.
    if (!Number.isFinite(this.farmerTargetDisplayHeight) || this.farmerTargetDisplayHeight <= 0) {
      this.farmerTargetDisplayHeight = REFERENCE_CELL_SIZE * CHARACTER_CELL_OCCUPANCY *
        getLanePerspectiveScale(this.laneYs, 2);
    }

    const origin = resolveFarmerFrameOrigin(bounds, frame, {
      preserveVerticalOffset: textureKey === "farmer-jump",
    });
    if (origin) sprite.setOrigin(origin.x, origin.y);
    else sprite.setOrigin(0.5, 1);
    this.farmerTextureScales ||= new Map();
    let textureScale = this.farmerTextureScales.get(textureKey);
    if (!Number.isFinite(textureScale)) {
      textureScale = resolveFarmerSheetScale(this.farmerTargetDisplayHeight, [referenceHeight]);
      if (!Number.isFinite(textureScale)) textureScale = 0.63;
      this.farmerTextureScales.set(textureKey, textureScale);
    }
    sprite.setScale(textureScale * (this.stageFarmerScaleMultiplier || 1));
  }

  createFarmerAnimations() {
    if (this.stageFarmerCustomTrimmedAtlas === true) {
      const texture = this.textures.get("farmer-idle");
      const authored = this.stageFarmerAtlasAnimations || {};
      const stateKeys = { walk: "farmer-walk", attack: "farmer-attack", hurt: "farmer-hit", death: "farmer-death" };
      try {
        for (const frame of this.stageFarmerAtlasFrames || []) {
          const name = String(frame.name ?? frame.index);
          if (texture.has(name)) continue;
          const added = texture.add(name, 0, frame.x, frame.y, frame.width, frame.height);
          if (!added || typeof added.setTrim !== "function") throw new Error("Could not register trimmed farmer frame " + name);
          added.setTrim(Number(frame.logicalWidth), Number(frame.logicalHeight), Number(frame.offsetX), Number(frame.offsetY), Number(frame.width), Number(frame.height));
        }
        let registered = 0;
        for (const [state, key] of Object.entries(stateKeys)) {
          const clip = authored[state];
          if (!clip || !Array.isArray(clip.frames) || clip.frames.length === 0) continue;
          const frameNames = clip.frames.map((reference) => {
            const value = reference && typeof reference === "object" ? (reference.frame ?? reference.name ?? reference.index) : reference;
            const index = Number(value);
            if (Number.isInteger(index) && index >= 0 && index < this.stageFarmerAtlasFrames.length) {
              return String(this.stageFarmerAtlasFrames[index].name ?? this.stageFarmerAtlasFrames[index].index);
            }
            const exact = String(value ?? "");
            return this.stageFarmerAtlasFrames.some((frame, i) => String(frame.name ?? frame.index ?? i) === exact) ? exact : null;
          }).filter((name) => name !== null);
          if (!frameNames.length) continue;
          if (this.anims.exists(key)) this.anims.remove(key);
          this.anims.create({
            key,
            frames: frameNames.map((frame) => ({ key: "farmer-idle", frame })),
            frameRate: Number(clip.fps) || Number(this.stageFarmerAtlasFrameConfig?.fps) || 10,
            repeat: clip.loop === true ? -1 : (clip.loop === false ? 0 : -1)
          });
          registered++;
        }
        return registered > 0;
      } catch (error) {
        console.warn("Custom trimmed farmer Atlas could not be registered.", error);
        this.farmerAssetFailed = true;
        return false;
      }
    }
    const definitions = [
      ["farmer-idle", "farmer-idle", 4, 1.5, -1],
      ["farmer-run", "farmer-run", 6, 8, -1],
      ["farmer-walk", "farmer-walk", 8, 6, -1],
      ["farmer-jump", "farmer-jump", 5, 6, 0],
      ["farmer-plant", "farmer-plant", 6, 8, 0],
      ["farmer-uproot", "farmer-uproot", 6, 8, 0],
      ["farmer-collect", "farmer-collect", 6, 8, 0],
      ["farmer-attack", "farmer-attack", 6, 8, 0],
      ["farmer-hit", "farmer-hit", 6, 8, 0],
      ["farmer-death", "farmer-death", 6, 6, 0]
    ];

    try {
      for (const [key, texture, frameCount, frameRate, repeat] of definitions) {
        if (!this.textures.exists(texture)) {
          throw new Error("Missing farmer animation texture: " + texture);
        }

        // Validate the real Phaser texture frames before building an animation.
        // This catches a changed/mis-sliced PNG instead of silently requesting
        // frame indices that do not exist and leaving the farmer stuck.
        const textureData = this.textures.get(texture);
        const availableFrameNames = Object.keys(textureData.frames)
          .filter((frameName) => frameName !== "__BASE");
        const clipName = key.replace("farmer-", "");
        const clipAliases = {
          run: ["run", "walk", "move"],
          walk: ["walk", "move", "run"],
          hit: ["hurt", "hit"],
          collect: ["collect", "harvest"],
          plant: ["plant", "planting"]
        };
        const authoredName = (clipAliases[clipName] || [clipName]).find((name) =>
          Object.hasOwn(this.stageFarmerAtlasAnimations || {}, name)
        );
        const authoredClip = this.stageFarmerAtlasAnimations?.[authoredName || clipName] || this.stageFarmerAtlasAnimations?.[key];
        const authoredFrames = Array.isArray(authoredClip?.frames) ? authoredClip.frames.map((reference) => {
          const value = reference && typeof reference === "object"
            ? (reference.frame ?? reference.name ?? reference.index ?? reference.id)
            : reference;
          if (typeof value === "number" && Number.isInteger(value) && value >= 0) return value;
          const text = String(value ?? "");
          if (/^\d+$/.test(text)) return Number(text);
          const frameIndex = this.stageFarmerAtlasFrames.findIndex((frame, index) =>
            String(frame?.name ?? frame?.index ?? index) === text
          );
          return frameIndex >= 0 ? frameIndex : null;
        }).filter((frame) => frame !== null) : [];
        const frames = authoredFrames.length
          ? authoredFrames.filter((frame) => frame < availableFrameNames.length)
          : Array.from({ length: Math.min(frameCount, availableFrameNames.length) }, (_, index) => index);
        if (!frames.length) throw new Error("Invalid farmer animation frames: " + key);
        if (this.anims.exists(key)) this.anims.remove(key);
        this.anims.create({
          key,
          frames: this.anims.generateFrameNumbers(texture, { frames }),
          frameRate: Number(authoredClip?.fps) || frameRate,
          repeat: authoredClip?.repeat === true ? -1 : (authoredClip?.repeat === false ? 0 : repeat)
        });
      }
      return true;
    } catch (error) {
      console.warn("Farmer animation assets unavailable; using fallback artwork.", error);
      this.farmerAssetFailed = true;
      return false;
    }
  }

  setFarmerAnimation(key) {
    if (!this.cavemanVisual || !this.cavemanVisual.active) return;
    if (!this.anims.exists(key)) return;
    if (key === "farmer-idle" && this.farmerForceIdleFrame) {
      this.cavemanVisual.stop();
      this.cavemanVisual.setTexture("farmer-idle", 0);
      this.normalizeFarmerFrame();
      return;
    }
    const currentKey = this.cavemanVisual.anims.currentAnim?.key;
    const actionAnimations = [
      "farmer-plant", "farmer-uproot", "farmer-attack",
      "farmer-hit", "farmer-death", "farmer-collect", "farmer-sling", "farmer-rescue"
    ];
    if (actionAnimations.includes(currentKey) && this.cavemanVisual.anims.isPlaying && key !== currentKey) return;
    if (currentKey === key && this.cavemanVisual.anims.isPlaying) return;
    this.cavemanVisual.play(key);
  }

  playFarmerAction(key, onComplete = null) {
    if (!this.cavemanVisual || !this.cavemanVisual.active) return;
    this.farmerForceIdleFrame = false;
    this.setFarmerAnimation(key);
    // Listen for this exact action. A generic animationcomplete listener can
    // be consumed by another farmer animation and leave planting locked.
    this.cavemanVisual.once("animationcomplete-" + key, () => {
      if (!this.cavemanVisual || !this.cavemanVisual.active) return;
      if (typeof onComplete === "function") onComplete();
      // Resume the correct locomotion state after an action. Planting and
      // uprooting can finish while the farmer is already sprinting home.
      this.setFarmerAnimation(
        this.plantingTarget
          ? "farmer-walk"
          : (this.farmerWantsToRun ? "farmer-run" : "farmer-idle")
      );
    });
  }

  createStoryFarmerAnimations() {
    // Optional sheets are validated independently so unfinished story art
    // never disables the existing farmer animations.
    const definitions = [
      ["farmer-sling", 6, 9, 0],
      ["farmer-rescue", 6, 8, 0],
      ["farmer-carry", 6, 8, -1]
    ];
    for (const [key, frameCount, frameRate, repeat] of definitions) {
      if (!this.textures.exists(key)) continue;
      const texture = this.textures.get(key);
      const available = Object.keys(texture.frames).filter((name) => name !== "__BASE").length;
      if (available < frameCount) {
        console.warn("Optional story sheet has too few frames:", key, available, "/", frameCount);
        continue;
      }
      if (this.anims.exists(key)) this.anims.remove(key);
      this.anims.create({
        key,
        frames: this.anims.generateFrameNumbers(key, { start: 0, end: frameCount - 1 }),
        frameRate,
        repeat
      });
    }
  }

  readAudioPreference(key, fallback) {
    try {
      const stored = window.localStorage.getItem("farmVsMonsters.audio." + key);
      return stored === null ? fallback : stored === "true";
    } catch (error) {
      return fallback;
    }
  }

  saveAudioPreference(key, value) {
    if (this.isStudioPlaytest) return;
    try {
      window.localStorage.setItem("farmVsMonsters.audio." + key, String(value));
    } catch (error) {
      // Audio preferences still remain active for the current game session.
    }
  }

  readAudioVolume(key, fallback) {
    try {
      const stored = window.localStorage.getItem("farmVsMonsters.audio." + key);
      if (stored === null) return fallback;
      const value = Number(stored);
      return Number.isFinite(value) ? PhaserMath.Clamp(value, 0, 100) : fallback;
    } catch (error) {
      return fallback;
    }
  }

  saveAudioPreferences() {
    this.saveAudioPreference("musicVolume", this.musicVolume);
    this.saveAudioPreference("effectsVolume", this.effectsVolume);
    this.saveAudioPreference("projectileVolume", this.projectileVolume);
    this.musicEnabled = this.musicVolume > 0;
    this.effectsSoundEnabled = this.effectsVolume > 0;
    this.projectileSoundEnabled = this.projectileVolume > 0;
    this.saveAudioPreference("projectileSoundEnabled", this.projectileSoundEnabled);
    this.saveAudioPreference("effectsSoundEnabled", this.effectsSoundEnabled);
    this.saveAudioPreference("musicEnabled", this.musicEnabled);
    this.registry.set("projectileSoundEnabled", this.projectileSoundEnabled);
    this.registry.set("effectsSoundEnabled", this.effectsSoundEnabled);
    this.registry.set("musicEnabled", this.musicEnabled);
  }





  resumeGameAudio() {
    const audioContext = this.sound && this.sound.context;
    if (!audioContext) return;

    // Browsers block Web Audio until a real user gesture. The first click
    // unlocks the context; start the soundtrack only after resume succeeds.
    if (audioContext.state === "suspended") {
      audioContext.resume().then(() => {
        if (audioContext.state !== "running" || this.audioSceneShuttingDown) return;
        if (this.musicEnabled && !this.gameOver) {
          // startBackgroundMusic emits the first note itself. Calling the
          // step again here would stack two notes on every pause/resume.
          this.startBackgroundMusic();
        }
      }).catch(() => {});
      return;
    }

    if (audioContext.state === "running" && this.musicEnabled && !this.musicTimer && !this.gameOver) {
      this.startBackgroundMusic();
    }
  }

  startBackgroundMusic() {
    if (!this.musicEnabled || this.musicVolume <= 0 || this.musicTimer || this.gameOver) return;
    this.musicTimer = this.time.addEvent({
      delay: 720,
      loop: true,
      callback: () => this.playBackgroundMusicStep()
    });
    // This may be called before the browser unlocks audio. The first real
    // user gesture calls resumeGameAudio(), which plays the opening note.
    this.playBackgroundMusicStep();
  }

  stopBackgroundMusic() {
    if (this.musicTimer) {
      this.musicTimer.remove(false);
      this.musicTimer = null;
    }
  }

  playBackgroundMusicStep() {
    if (this.musicVolume <= 0) return;
    const audioContext = this.sound && this.sound.context;
    if (!audioContext || typeof audioContext.createOscillator !== "function") return;
    try {
      if (audioContext.state === "suspended") {
        audioContext.resume().catch(() => {});
        return;
      }
      const progression = [
        [130.81, 164.81, 196.00],
        [110.00, 146.83, 174.61],
        [87.31, 130.81, 164.81],
        [98.00, 146.83, 196.00],
      ];
      const chord = progression[Math.floor(this.musicStep / 4) % progression.length];
      const note = chord[this.musicStep % chord.length];
      const start = audioContext.currentTime;
      const bass = audioContext.createOscillator();
      const pad = audioContext.createOscillator();
      const bassGain = audioContext.createGain();
      const padGain = audioContext.createGain();
      const filter = audioContext.createBiquadFilter();
      bass.type = "triangle";
      bass.frequency.setValueAtTime(note / 2, start);
      pad.type = "sine";
      pad.frequency.setValueAtTime(note, start);
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(520, start);
      bassGain.gain.setValueAtTime(0.0001, start);
      bassGain.gain.linearRampToValueAtTime(0.13 * this.musicVolume / 100, start + 0.12);
      bassGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.88);
      padGain.gain.setValueAtTime(0.0001, start);
      padGain.gain.linearRampToValueAtTime(0.085 * this.musicVolume / 100, start + 0.18);
      padGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.9);
      bass.connect(bassGain);
      bassGain.connect(audioContext.destination);
      pad.connect(filter);
      filter.connect(padGain);
      padGain.connect(audioContext.destination);
      bass.start(start);
      pad.start(start);
      bass.stop(start + 0.91);
      pad.stop(start + 0.91);
      this.musicStep = (this.musicStep + 1) % 16;
    } catch (error) {
      // Music is optional and must never interrupt the game loop.
    }
  }

  recordStudioTestEvent(eventName, entityType = this.studioTestType, detail = {}) {
    if (!this.isStudioPlaytest || !this.studioTestId || entityType !== this.studioTestType) return false;
    const event = createStudioTestEvent({
      assetId: this.studioTestId,
      sessionId: this.studioTestSessionId,
      entityType,
      event: eventName,
      detail
    });
    if (!event) return false;
    this.studioTestEventLog.push(event);
    if (this.studioTestEventLog.length > 100) this.studioTestEventLog.shift();
    return emitStudioTestEvent(window, event);
  }

  createStudioTestPlant() {
    if (!this.isStudioPlaytest || this.studioTestType !== "plant" || !this.studioTestId) return false;
    const studioPlant = this.studioPlants?.find((entry) => entry.id === this.studioTestId);
    if (!studioPlant) return false;
    if (this.studioTestPlant?.view?.active) this.studioTestPlant.view.destroy();
    const type = studioPlant.runtimeType || canonicalPlantId(studioPlant.id);
    const col = 2;
    const row = 2;
    const point = this.gridCellCenter(col, row);
    const view = this.drawCatalogPlant(type, point.x, point.y, row);
    if (!view?.active) return false;
    const combat = studioPlant.combat || {};
    const hp = Math.max(1, Number(combat.hp) || 1);
    const plant = {
      id: studioPlant.id,
      type,
      col,
      row,
      x: point.x,
      y: point.y,
      hp,
      maxHp: hp,
      alive: true,
      cooldown: 0,
      studioPlant,
      studioTestTarget: true,
      view
    };
    this.studioTestPlant = plant;
    this.plants = (this.plants || []).filter((entry) => !entry.studioTestTarget);
    this.plants.push(plant);
    this.updatePlantIdleMotion(plant, 0);
    this.recordStudioTestEvent("spawn", "plant", { played: Boolean(view.active) });
    if (typeof window !== "undefined" && window.parent !== window) {
      window.parent.postMessage({
        type: "farm-studio-test-ready",
        assetId: this.studioTestId,
        sessionId: this.studioTestSessionId,
        entityType: "plant"
      }, window.location.origin);
    }
    return true;
  }

  playStudioTestPlantState(plant, state) {
    if (!plant?.view?.active || !plant?.studioPlant) return false;
    const pvzRig = plant.view.getData?.("studioPvzRig");
    const pvzAnimation = plant.studioPlant.pvzRigProfile?.animations?.[state];
    if (pvzRig && pvzAnimation) {
      pvzRig.setDefinition(pvzAnimation);
      pvzRig.play(1);
      return true;
    }
    const skeletalRig = plant.view.getData?.("studioSkeletalRig");
    const skeletalClip = state === "idle" ? resolveSkeletalIdleClip(skeletalRig?.profile) : { id: state };
    if (skeletalRig?.profile?.clips?.some((clip) => clip.id === skeletalClip?.id)) {
      return this.playStudioSkeletalRig(skeletalRig, skeletalClip.id);
    }
    return this.playStudioAnimationState(plant.view, plant.studioPlant, "plant", state, { restart: true });
  }

  handleStudioPlantTestCommand(command) {
    if (this.studioTestType !== "plant" || !this.studioTestPlant) return false;
    let plant = this.studioTestPlant;
    if (command === "spawn") return this.createStudioTestPlant();
    if (!plant.alive || !plant.view?.active) return false;
    if (command === "idle") {
      const played = this.playStudioTestPlantState(plant, "idle");
      if (played) this.recordStudioTestEvent("idle", "plant", { played: true });
      return played;
    }
    if (command === "attack") {
      const played = this.playStudioTestPlantState(plant, "attack");
      if (played) this.recordStudioTestEvent("attack", "plant", { played });
      return Boolean(played);
    }
    if (command === "hit") {
      const played = this.playStudioTestPlantState(plant, "hit");
      if (!played) return false;
      this.recordStudioTestEvent("hit", "plant", { played: true });
      return true;
    }
    if (command === "death") {
      const skeletalRig = plant.view.getData?.("studioSkeletalRig");
      const pvzRig = plant.view.getData?.("studioPvzRig");
      const hasSkeletalDeath = skeletalRig?.profile?.clips?.some((clip) => clip.id === "death");
      const hasPvzDeath = Boolean(pvzRig && plant.studioPlant.pvzRigProfile?.animations?.death);
      if (hasSkeletalDeath || hasPvzDeath) {
        this.playAtlasCharacterAudio(plant.studioPlant, "death", plant);
        plant.alive = false;
        const finishDeath = () => {
          if (plant.view?.active) plant.view.destroy();
          if (plant.energyCounter?.active) plant.energyCounter.destroy();
        };
        if (hasSkeletalDeath) this.playStudioSkeletalRig(skeletalRig, "death", finishDeath);
        else {
          const definition = plant.studioPlant.pvzRigProfile.animations.death;
          pvzRig.setDefinition(definition);
          pvzRig.play(1);
          const durationMs = Math.max(450, Math.min(6000, 1000 / Math.max(0.1, Number(definition.freq) || 1)));
          this.time.delayedCall(durationMs, finishDeath);
        }
      } else return false;
      this.recordStudioTestEvent("death", "plant", { played: true });
      return true;
    }
    return false;
  }

  recordStudioMonsterTestScenario(monster, scenario) {
    const required = getRequiredMonsterTestScenarios({ singleImageProfile: monster?.studioMonster?.singleImageProfile || {}, monsterBehavior: monster?.studioMonster?.monsterBehavior || {}, combat: monster?.studioMonster?.combat || null, fxProfile: monster?.studioMonster?.fxProfile || null });
    if (!this.isStudioPlaytest || !this.studioMonsterTestId || monster?.studioMonster?.id !== this.studioMonsterTestId ||
        !required.includes(scenario) || this.studioMonsterTestScenarios.has(scenario)) return false;
    this.studioMonsterTestScenarios.add(scenario);
    this.recordStudioTestEvent(scenario, "monster");
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("farm-monster-test-scenario", {
        detail: { assetId: this.studioMonsterTestId, sessionId: this.studioMonsterTestSessionId, scenario, observedAt: Date.now() }
      }));
      if (window.parent !== window) window.parent.postMessage({ type: "farm-monster-test-scenario", assetId: this.studioMonsterTestId, sessionId: this.studioMonsterTestSessionId, scenario }, window.location.origin);
    }
    return true;
  }

  updateMonsterMovementEvent(monster, moving) {
    if (!monster?.studioMonster?.atlasFormat && !(Array.isArray(monster?.studioMonster?.atlasFrames) && monster.studioMonster.atlasFrames.length)) return false;
    const behavior = monster?.studioMonster?.monsterProductionProfile?.behavior || monster?.studioMonster?.monsterBehavior;
    if (!behavior?.events?.walk) return false;
    const previous = monster.lastAtlasMovementEventState || "idle";
    if (moving) {
      if (previous !== "walk") this.emitMonsterEvent(monster, "walk");
      monster.lastAtlasMovementEventState = "walk";
      return true;
    }
    if (previous === "walk") this.emitMonsterEvent(monster, "idle");
    monster.lastAtlasMovementEventState = "idle";
    return true;
  }

  emitMonsterEvent(monster, eventId, extra = {}) {
    if (eventId !== "walk" && monster?.lastAtlasMovementEventState === "walk") monster.lastAtlasMovementEventState = "idle";
    if (!["walk", "run", "jump", "land", "spawn", "projectile"].includes(eventId)) {
      this.recordStudioMonsterTestScenario(monster, eventId);
    }
    if (!this.monsterEvents) return { handled: false, hasSound: false, hasProjectile: false };
    return this.monsterEvents.emit(monster, eventId, extra);
  }

  createMonsterEventHost() {
    return {
      // Sounds go through playSfx so master mute/volume and the cooldown map still apply.
      playSound: (key, { volume = 1, rate = 1, loop = false, durationMs = null, monster = null } = {}) => this.playAuthoredSfx(key, (Number(this.effectsVolume) || 0) * volume, rate, loop, durationMs, monster),
      stopSound: (key, { monster = null } = {}) => this.stopAuthoredSfx(key, monster),
      playEffect: (action, { monster } = {}) => {
        if (!monster?.view?.active || !this.effectDirector) return false;
        const base = this.effectPoint(monster.view);
        if (!base) return false;
        const point = { ...base, x: base.x + (action.offset?.x || 0), y: base.y + (action.offset?.y || 0), facing: -1 };
        if (action.channel) return Boolean(this.playFxKitProfileEffect(this.fxKitAssetForTarget(point), action.channel, {
          ...point, depth: (Number(monster.view.depth) || 0) + 1,
          scale: action.scale, alpha: action.alpha, rotation: action.rotation,
          intensity: action.intensity, speed: action.speed, durationMs: action.durationMs
        }));
        return Boolean(this.effectDirector.play(action.effectId, { ...point, depth: (Number(monster.view.depth) || 0) + 1, scale: action.scale, alpha: action.alpha, rotation: action.rotation, intensity: action.intensity, speed: action.speed, durationMs: action.durationMs }));
      },
      setMotion: (monster, action) => {
        if (!monster || !monster.view?.active || (!monster.alive && action.state !== "death")) return false;
        if (action.state === "jump" && monster.studioMonster?.singleImageProfile &&
            !isSingleImageMonsterJumpEnabled(monster.studioMonster.singleImageProfile)) return false;
        const durationMs = Math.max(80, Math.min(10000, Number(action.durationMs) || 900));
        monster.eventMotion = { state: action.state, override: action.override, until: (Number(this.time?.now) || 0) + durationMs };
        return true;
      },
      spawnProjectile: (monster, action, context = {}) => {
        const attack = monster?.studioMonster?.monsterBehavior?.attacks?.find((entry) => entry.id === action.attackId);
        if (!attack || attack.enabled === false || attack.kind !== "projectile") return false;
        const target = context.target;
        if (!target?.alive || !target.view?.active) return false;
        const cooldowns = monster.authoredProjectileCooldowns instanceof Map
          ? monster.authoredProjectileCooldowns
          : (monster.authoredProjectileCooldowns = new Map());
        const now = Number(this.time?.now) || 0;
        if (now < (Number(cooldowns.get(attack.id)) || 0)) return false;
        const fired = this.fireMonsterLoadoutProjectile(monster, target, { ...(attack.projectile || {}), damageMultiplier: attack.damageMultiplier });
        if (fired) cooldowns.set(attack.id, now + Math.max(250, Math.min(30000, Number(attack.cooldownMs) || 1800)));
        return fired;
      }
    };
  }

  /** Authored Studio sound: explicit pitch, same guards as playSfx (cache, volume, mute via Phaser). */
  playAuthoredSfx(key, volume, rate = 1, loop = false, durationMs = null, owner = null) {
    if (!this.sound || !this.cache.audio.exists(key) || !(volume > 0)) return false;
    const config = { volume: PhaserMath.Clamp(volume / 100, 0, 1), rate: PhaserMath.Clamp(rate, 0.5, 2), loop: Boolean(loop) };
    let sound = null;
    try {
      sound = this.sound.add(key, config);
      if (!sound) return false;
      if (!this.authoredMonsterSoundInstances) this.authoredMonsterSoundInstances = new Map();
      const instances = this.authoredMonsterSoundInstances.get(key) || new Set();
      this.authoredMonsterSoundInstances.set(key, instances);
      instances.add(sound);
      sound.__studioOwner = owner;
      let released = false;
      let durationTimer = null;
      const release = (stop = false) => {
        if (released) return;
        released = true;
        durationTimer?.remove?.(false);
        sound.off?.("complete", onComplete);
        instances.delete(sound);
        if (!instances.size) this.authoredMonsterSoundInstances?.delete(key);
        if (stop && sound.isPlaying) sound.stop();
        sound.destroy();
      };
      const onComplete = () => release(false);
      sound.once("complete", onComplete);
      sound.__studioStop = () => release(true);
      if (Number(durationMs) > 0) {
        durationTimer = this.time?.delayedCall?.(Math.max(20, Math.min(10000, Number(durationMs))), () => release(true)) || null;
      }
      if (!sound.play()) {
        release(true);
        return false;
      }
      return true;
    } catch {
      try { sound?.__studioStop?.(); } catch {}
      return false;
    }
  }

  playAtlasCharacterAudio(asset, state, owner = null) {
    const choices = (Array.isArray(asset?.atlasAudio) ? asset.atlasAudio : []).filter((entry) =>
      entry?.state === state && typeof entry.key === "string" &&
      (entry.key.startsWith("studio-plant-sound-") || entry.key.startsWith("studio-monster-sound-")) && this.cache.audio.exists(entry.key)
    );
    if (!choices.length) return false;
    const eligible = choices.filter((entry) => Math.random() < Math.max(0, Math.min(1, Number(entry.probability ?? 1))));
    if (!eligible.length) return false;
    const totalWeight = eligible.reduce((sum, entry) => sum + Math.max(0.01, Number(entry.weight) || 1), 0);
    let roll = Math.random() * totalWeight;
    let selected = eligible[eligible.length - 1];
    for (const entry of eligible) {
      roll -= Math.max(0.01, Number(entry.weight) || 1);
      if (roll <= 0) { selected = entry; break; }
    }
    const group = String(selected.group || ("atlas-" + state));
    const cooldownMs = Math.max(0, Math.min(10000, Number(selected.cooldownMs ?? (state === "walk" ? 0 : 250)) || 0));
    const now = Number(this.time?.now) || Date.now();
    if (!this.atlasAudioCueCooldowns) this.atlasAudioCueCooldowns = new WeakMap();
    if (!this.atlasAudioCueCooldownFallback) this.atlasAudioCueCooldownFallback = new Map();
    let cooldowns = this.atlasAudioCueCooldownFallback;
    if (owner && typeof owner === "object") {
      cooldowns = this.atlasAudioCueCooldowns.get(owner);
      if (!cooldowns) {
        cooldowns = new Map();
        this.atlasAudioCueCooldowns.set(owner, cooldowns);
      }
    }
    const lastPlayed = cooldowns.get(group);
    if (cooldownMs > 0 && lastPlayed != null && now - lastPlayed < cooldownMs) return false;
    const volume = Math.max(0, Math.min(1, Number(selected.volume ?? 1)));
    const rate = Math.max(0.5, Math.min(2, Number(selected.rate ?? 1)));
    const loop = selected.loop ?? (state === "walk");
    const clip = asset?.atlasAnimations?.[state] || asset?.animations?.[state] || null;
    const frames = Array.isArray(clip?.frames) ? clip.frames : [];
    const fps = Number(clip?.fps ?? asset?.atlasFrameConfig?.fps) || 10;
    const motionDurationMs = frames.reduce((sum, frame, index) => {
      const duration = Number(frame?.durationMs ?? clip?.frameDurationsMs?.[index] ?? frame?.duration ?? clip?.frameDurationMs);
      return sum + (Number.isFinite(duration) && duration > 0 ? duration : 1000 / fps);
    }, 0);
    const atMs = Math.max(0, Number(selected.atMs) || 0);
    const play = () => {
      const played = this.playAuthoredSfx(
        selected.key, (Number(this.effectsVolume) || 0) * volume, rate, loop,
        selected.durationMs ?? null, owner
      );
      if (played && loop && motionDurationMs > atMs) {
        this.time.delayedCall(motionDurationMs - atMs, () => this.stopAuthoredSfx(selected.key, owner));
      }
      return played;
    };
    const played = atMs > 0 && this.time?.delayedCall
      ? (this.time.delayedCall(atMs, play), true)
      : play();
    if (played) cooldowns.set(group, now);
    return played;
  }

  stopAuthoredSfx(key, owner = null) {
    const instances = this.authoredMonsterSoundInstances?.get(key);
    if (!instances?.size) return false;
    let stopped = false;
    for (const sound of [...instances]) {
      if (owner && sound.__studioOwner !== owner) continue;
      sound.__studioStop?.();
      stopped = true;
    }
    return stopped;
  }

  stopAllAuthoredSfx() {
    if (!this.authoredMonsterSoundInstances?.size) return;
    for (const key of [...this.authoredMonsterSoundInstances.keys()]) this.stopAuthoredSfx(key);
    this.authoredMonsterSoundInstances.clear();
  }

  playSfx(key, volume = this.effectsVolume, cooldownMs = 0) {
    if (!this.sound || !this.cache.audio.exists(key) || volume <= 0) return false;
    const now = this.time ? this.time.now : 0;
    const lastPlayed = this.sfxCooldowns && this.sfxCooldowns.has(key)
      ? this.sfxCooldowns.get(key)
      : -Infinity;
    if (cooldownMs > 0 && now - lastPlayed < cooldownMs) return false;
    try {
      // Small per-play rate variation keeps repeated cartoon impacts from sounding mechanical.
      this.sound.play(key, {
        volume: PhaserMath.Clamp(volume / 100, 0, 1),
        rate: PhaserMath.FloatBetween(0.9, 1.1)
      });
      if (this.sfxCooldowns) this.sfxCooldowns.set(key, now);
      return true;
    } catch {
      // Sound is optional; never let a failed audio device interrupt gameplay.
      return false;
    }
  }

  applySquashStretch(target, {
    preX = 0.9,
    preY = 1.12,
    impactX = 1.14,
    impactY = 0.8,
    durationMs = 150
  } = {}) {
    if (!target?.active || !this.tweens) return false;
    const baseX = Number.isFinite(target.__juiceBaseScaleX) ? target.__juiceBaseScaleX : (target.scaleX || 1);
    const baseY = Number.isFinite(target.__juiceBaseScaleY) ? target.__juiceBaseScaleY : (target.scaleY || 1);
    target.__juiceBaseScaleX = baseX;
    target.__juiceBaseScaleY = baseY;
    this.tweens.killTweensOf(target);
    target.setScale(baseX * preX, baseY * preY);
    this.tweens.add({
      targets: target,
      scaleX: baseX * impactX,
      scaleY: baseY * impactY,
      duration: Math.max(70, durationMs),
      ease: "Back.easeOut",
      yoyo: true,
      hold: 24,
      onComplete: () => {
        if (target.active) target.setScale(baseX, baseY);
      }
    });
    return true;
  }

  juiceCameraImpact({ heavy = false, zoomPunch = false } = {}) {
    const camera = this.cameras?.main;
    if (!camera || this.gameOver) return false;
    camera.shake(heavy ? 130 : 90, heavy ? 0.0038 : 0.0018);
    if (zoomPunch) {
      const baseZoom = Number.isFinite(camera.__juiceBaseZoom) ? camera.__juiceBaseZoom : (camera.zoom || 1);
      camera.__juiceBaseZoom = baseZoom;
      this.cameraJuiceTween?.stop?.();
      this.cameraJuiceTween = this.tweens.add({
        targets: camera,
        zoom: baseZoom * (heavy ? 1.055 : 1.025),
        duration: 90,
        ease: "Quad.easeOut",
        yoyo: true,
        hold: 45,
        onComplete: () => { if (camera) camera.setZoom?.(baseZoom); }
      });
    }
    return true;
  }

  playMonster01Voice(kind = "growl", intensity = 1) {
    // Original procedural cartoon animal vocals: generated with Web Audio,
    // so the game ships no third-party recordings or restrictive audio files.
    const context = this.sound && this.sound.context;
    if (!context || context.state !== "running" || typeof context.createOscillator !== "function") return false;
    if (this.effectsVolume <= 0) return false;

    const now = context.currentTime;
    const master = context.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.linearRampToValueAtTime(
      PhaserMath.Clamp((this.effectsVolume / 100) * intensity * 0.34, 0, 0.34),
      now + 0.018
    );
    master.connect(context.destination);

    const addTone = (startFrequency, endFrequency, duration, waveform = "sawtooth", offset = 0, level = 0.42) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = waveform;
      oscillator.frequency.setValueAtTime(startFrequency, now + offset);
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(35, endFrequency), now + offset + duration);
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.linearRampToValueAtTime(level, now + offset + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + duration);
      oscillator.connect(gain);
      gain.connect(master);
      oscillator.start(now + offset);
      oscillator.stop(now + offset + duration + 0.025);
    };

    if (kind === "laugh") {
      // Three quick, pitch-bending cackles with a bright, silly nasal tone.
      [0, 0.16, 0.34].forEach((offset, index) => {
        addTone(610 - index * 65, 390 + index * 24, 0.19, "square", offset, 0.34);
        addTone(1220 - index * 110, 760, 0.13, "triangle", offset + 0.015, 0.10);
      });
      master.gain.setValueAtTime(0.0001, now + 0.68);
    } else if (kind === "yelp") {
      // A short upward squeak followed by a falling, soft whimper.
      addTone(760, 310, 0.24, "triangle", 0, 0.52);
      addTone(420, 190, 0.28, "sine", 0.19, 0.25);
      master.gain.setValueAtTime(0.0001, now + 0.52);
    } else if (kind === "bite") {
      // A playful low chomp with a tiny high-frequency snap.
      addTone(250, 78, 0.16, "sawtooth", 0, 0.40);
      addTone(1250, 420, 0.055, "square", 0, 0.13);
      master.gain.setValueAtTime(0.0001, now + 0.21);
    } else {
      // A short, rounded growl with two wobbling harmonics.
      addTone(145, 78, 0.42, "sawtooth", 0, 0.40);
      addTone(292, 156, 0.34, "triangle", 0.025, 0.18);
      master.gain.setValueAtTime(0.0001, now + 0.46);
    }
    return true;
  }

  playPlantSound() {
    this.playSfx("sfx-plant-dig", this.effectsVolume * 0.78, 120);
  }

  playUprootSound() {
    this.playSfx("sfx-plant-rustle", this.effectsVolume * 0.72, 120);
  }

  playMonsterBiteSound() {
    this.playSfx("sfx-monster-bite", this.effectsVolume * 0.54, 220);
    this.playMonster01Voice("bite", 0.9);
  }

  playThornSound() {
    this.playSfx("sfx-thorn-launch", this.projectileVolume * 0.7, 85);
  }

  playMonsterHitSound() {
    this.playSfx("sfx-monster-hit", this.effectsVolume * 0.58, 70);
  }

  playThornImpactSound() {
    this.playSfx("sfx-thorn-impact", this.projectileVolume * 0.48, 90);
  }

  playMonsterDefeatSound() {
    this.playSfx("sfx-monster-defeat", this.effectsVolume * 0.78, 100);
  }

  playCoinRewardSound() {
    this.playSfx("sfx-coin-collect", this.effectsVolume * 0.5, 100);
  }

  playEnergyCollectSound() {
    this.playSfx("sfx-coin-collect", this.effectsVolume * 0.42, 100);
  }

  playMonsterJumpSound() {
    this.playSfx("sfx-monster-jump", this.effectsVolume * 0.52, 100);
  }

  playMonsterLandSound() {
    this.playSfx("sfx-monster-land", this.effectsVolume * 0.62, 100);
  }

  playFarmerFootsteps(dt) {
    this.farmerFootstepCooldownMs -= dt * 1000;
    if (this.farmerFootstepCooldownMs > 0) return;
    const key = Math.random() < 0.5 ? "sfx-grass-step-01" : "sfx-grass-step-02";
    this.playSfx(key, this.effectsVolume * 0.24, 80);
    this.farmerFootstepCooldownMs = 285;
  }


  openCollectionMenuTab(tab) {
    if (!this.collectionMenuOpen) this.toggleCollectionMenu();
    this.collectionMenuTab = tab;
    this.renderCollectionMenu();
  }



  toggleCollectionMenu() {
    if (this.gameOver) return;
    if (this.inventoryOpen) this.closeInventory();
    if (this.collectionMenuOpen) {
      this.closeCollectionMenu();
      return;
    }
    this.collectionMenuOpen = true;
    this.collectionMenuTab = "phases";
    this.collectionMenuLayer = this.add.container(560, 340).setDepth(90);
    this.collectionMenuLayer.add(this.add.rectangle(0, 0, 1120, 680, 0x102b1c, 0.48).setInteractive());
    const panelGlow = this.add.rectangle(0, 0, 774, 584, 0x9fe0a2, 0.14).setStrokeStyle(1, 0xffffff, 0.34);
    const panel = this.add.rectangle(0, 0, 760, 570, 0x286b43, 0.62).setStrokeStyle(1.5, 0xf2fff1, 0.82);
    const panelInset = this.add.rectangle(0, 0, 742, 552, 0xb6edbc, 0.1).setStrokeStyle(1, 0xeaffeb, 0.34);
    this.collectionMenuLayer.add([panelGlow, panel, panelInset]);
    this.collectionMenuLayer.add(this.add.rectangle(0, -274, 738, 40, 0x83ce91, 0.26).setStrokeStyle(1, 0xf2fff1, 0.68));
    this.collectionMenuLayer.add(this.add.text(0, -274, "دفتر المزرعة والمغامرة  ·  FARM JOURNAL", {
      fontFamily: "Arial", fontSize: "19px", color: "#f2fff1", fontStyle: "bold", stroke: "#17442d", strokeThickness: 2
    }).setOrigin(0.5));
    const close = this.add.text(350, -274, "✕", {
      fontFamily: "Arial", fontSize: "23px", color: "#f2fff1", backgroundColor: "rgba(113,190,132,0.55)",
      padding: { x: 8, y: 2 }, stroke: "#eaffeb", strokeThickness: 1
    }).setOrigin(0.5).setAlpha(0.88).setInteractive({ useHandCursor: true });
    close.on("pointerover", () => close.setScale(1.08).setAlpha(1));
    close.on("pointerout", () => close.setScale(1).setAlpha(0.88));
    close.on("pointerdown", () => this.closeCollectionMenu());
    this.collectionMenuLayer.add(close);
    this.collectionMenuTabs = this.add.container(0, -220);
    this.collectionMenuLayer.add(this.collectionMenuTabs);
    this.collectionMenuContent = this.add.container(0, -160);
    this.collectionMenuLayer.add(this.collectionMenuContent);
    this.renderCollectionMenu();
  }

  closeCollectionMenu() {
    this.collectionMenuOpen = false;
    if (this.collectionMenuLayer) this.collectionMenuLayer.destroy(true);
    this.collectionMenuLayer = null;
  }

  renderCollectionMenu() {
    if (!this.collectionMenuLayer) return;
    this.collectionMenuTabs.removeAll(true);
    this.collectionMenuContent.removeAll(true);
    const locale = typeof window !== "undefined" ? window.localStorage.getItem("farmVsMonsters.language") || "ar" : "ar";
    const tabs = [
      ["phases", locale === "ar" ? "المراحل" : "PHASES"],
      ["plants", locale === "ar" ? "النباتات" : "PLANTS"],
      ["coins", locale === "ar" ? "المغارة والنقود" : "CAVE & COINS"],
      ["monsters", locale === "ar" ? "الوحوش" : "MONSTERS"]
    ];
    tabs.forEach(([id, label], index) => {
      const x = -270 + index * 180;
      const active = this.collectionMenuTab === id;
      const tabColors = [0x83ce91, 0x69b981, 0x4f9d68, 0x347d50];
      const bg = this.add.rectangle(x, 0, 164, 42, active ? tabColors[index] : 0xcdf2d1, active ? 0.58 : 0.18)
        .setStrokeStyle(1, 0xf2fff1, active ? 0.92 : 0.54).setInteractive({ useHandCursor: true });
      const txt = this.add.text(x, 0, label, {
        fontFamily: "Arial", fontSize: "15px", color: "#f2fff1", fontStyle: "bold", stroke: "#17442d", strokeThickness: 1
      }).setOrigin(0.5);
      bg.on("pointerover", () => {
        if (!active) bg.setFillStyle(tabColors[index], 0.56).setStrokeStyle(1, 0xf2fff1, 0.82);
        bg.setScale(1.025);
      });
      bg.on("pointerout", () => {
        bg.setFillStyle(active ? tabColors[index] : 0xcdf2d1, active ? 0.58 : 0.18)
          .setStrokeStyle(1, 0xf2fff1, active ? 0.92 : 0.54)
          .setScale(1);
      });
      bg.on("pointerdown", () => { this.collectionMenuTab = id; this.renderCollectionMenu(); });
      this.collectionMenuTabs.add([bg, txt]);
    });
    const content = this.collectionMenuContent;
    const addLabel = (x, y, value, size = 19, color = "#ffffff") =>
      content.add(this.add.text(x, y, value, { fontFamily: "Georgia", fontSize: size + "px", color, fontStyle: "bold", align: "center", wordWrap: { width: 650 } }).setOrigin(0.5));
    const addRow = (y, imageKey, title, detail, locked = false) => {
      content.add(this.add.rectangle(0, y, 660, 72, 0x9fe0a2, 0.16).setStrokeStyle(1, 0xf2fff1, 0.58));
      if (imageKey && this.textures.exists(imageKey)) {
        const icon = this.add.image(-285, y, imageKey).setDisplaySize(54, 54);
        content.add(icon);
      } else {
        addLabel(-285, y, locked ? "🔒" : "❖", 27, "#ffffff");
      }
      addLabel(-115, y - 11, title, 17);
      addLabel(120, y + 15, detail, 13, "#ffffff");
      if (locked) addLabel(285, y, "🔗  🗝", 20, "#ffffff");
    };
    if (this.collectionMenuTab === "phases") {
      addLabel(0, -10, locale === "ar" ? "اختر مغامرتك — المرحلة الأولى متاحة" : "Choose your adventure — Stage 1 is available", 17);
      for (let stage = 1; stage <= 10; stage += 1) {
        const row = Math.floor((stage - 1) / 2);
        const col = (stage - 1) % 2;
        const x = col === 0 ? -170 : 170;
        content.add(this.add.rectangle(x, 35 + row * 82, 300, 82, stage === 1 ? 0x83ce91 : 0x3c8054, stage === 1 ? 0.3 : 0.2).setStrokeStyle(1, 0xf2fff1, 0.56));
        const unlocked = stage === 1;
        if (stage === 1 && this.textures.exists("phase-one-emblem")) {
          content.add(this.add.image(x - 105, 65 + row * 100, "phase-one-emblem").setDisplaySize(90, 58));
        } else {
          content.add(this.add.text(x - 105, 65 + row * 100, unlocked ? "I" : "🔒", { fontSize: "30px", color: "#ffffff", stroke: "#17442d", strokeThickness: 3 }).setOrigin(0.5));
        }
        content.add(this.add.text(x + 35, 18 + row * 82, locale === "ar" ? "المرحلة " + stage : "STAGE " + stage, { fontSize: "17px", color: "#f2fff1", fontStyle: "bold", stroke: "#17442d", strokeThickness: 1 }).setOrigin(0.5));
        content.add(this.add.text(x + 35, 48 + row * 82, unlocked ? (locale === "ar" ? "متاحة للعب" : "AVAILABLE") : (locale === "ar" ? "مغلقة — تحتاج مفتاحاً" : "LOCKED · KEY REQUIRED"), { fontSize: "12px", color: "#eaffeb", fontStyle: "bold", stroke: "#17442d", strokeThickness: 1 }).setOrigin(0.5));
      }
      addLabel(0, 435, locale === "ar" ? "ستُفتح المراحل التالية بعد إكمال المغامرات السابقة." : "Complete earlier adventures to unlock later stages.", 13, "#ffffff");
    } else if (this.collectionMenuTab === "plants") {
      addLabel(0, -8, locale === "ar" ? "النباتات المسجلة في Studio" : "PLANTS REGISTERED IN STUDIO", 17);
      const plants = this.studioPlants || [];
      if (plants.length === 0) {
        addLabel(0, 155, locale === "ar" ? "لا توجد نباتات بعد. أضف أول نبتة من Studio." : "No plants yet. Add the first plant in Studio.", 15);
      } else {
        plants.slice(0, 6).forEach((plant, index) => {
          const imageKey = plant.textureKey && this.textures.exists(plant.textureKey) ? plant.textureKey : null;
          addRow(55 + index * 88, imageKey, String(plant.name || plant.nameAr || plant.id),
            (plant.combat?.mode || "—") + " · " + (Number(plant.combat?.energyCost) || 0) + " energy");
        });
      }
    } else if (this.collectionMenuTab === "coins") {
      if (this.textures.exists("treasure-cave-menu")) {
        content.add(this.add.image(0, 115, "treasure-cave-menu").setDisplaySize(610, 310));
      } else {
        content.add(this.add.rectangle(0, 115, 610, 310, 0x35bceb, 0.14).setStrokeStyle(1, 0xffffff, 0.62));
        addLabel(0, 60, locale === "ar" ? "مغارة الكنز — بانتظار رسم المغارة" : "TREASURE CAVE — ARTWORK PENDING", 18);
      }
      addLabel(0, 185, (locale === "ar" ? "رصيدك الحالي: " : "CURRENT BALANCE: ") + this.coins.toLocaleString() + "  🪙", 25, "#ffffff");
      addLabel(0, 270, locale === "ar" ? "كل وحش 01 مهزوم يمنحك 8 نقود. ستُضاف آلية شراء النباتات لاحقاً." : "Rewards and purchases will follow the published stage and Studio configuration.", 13, "#ffffff");
    } else {
      addLabel(0, -8, locale === "ar" ? "الوحوش المسجلة في Studio" : "MONSTERS REGISTERED IN STUDIO", 17);
      const monsters = this.studioMonsters || [];
      if (monsters.length === 0) {
        addLabel(0, 155, locale === "ar" ? "لا توجد وحوش بعد. أضف أول وحش من Studio." : "No monsters yet. Add the first monster in Studio.", 15);
      } else {
        monsters.slice(0, 6).forEach((monster, index) => {
          const imageKey = monster.textureKey && this.textures.exists(monster.textureKey) ? monster.textureKey : null;
          addRow(55 + index * 88, imageKey, String(monster.name || monster.nameAr || monster.id),
            String(monster.monsterProfile?.baseArchetype || "Studio-authored"));
        });
      }
    }
  }

  openInventory() {
    if (this.gameOver || this.isPaused || this.inventoryOpen) return;
    if (this.collectionMenuOpen) this.closeCollectionMenu();
    this.inventoryOpen = true;
    this.inventoryTab = "plants";
    this.inventorySelectedPlant = this.studioPlants?.[0]?.runtimeType || this.studioPlants?.[0]?.id || "";
    this.inventoryLayer = this.add.container(560, 340).setDepth(110);
    this.inventoryLayer.add(
      this.add.rectangle(0, 0, 1120, 680, 0x101a13, 0.68).setInteractive()
    );

    // The uploaded wood frame is kept at its original aspect ratio. A parchment
    // panel sits behind it, while all inventory content stays inside its border.
    this.inventoryLayer.add(
      this.add.rectangle(0, 0, 500, 548, 0x286b43, 0.58)
        .setStrokeStyle(1.5, 0xf2fff1, 0.76)
    );
    if (this.textures.exists("inventory-wood-frame")) {
      this.inventoryLayer.add(
        this.add.image(0, 0, "inventory-wood-frame").setDisplaySize(570, 620)
      );
    } else {
      this.inventoryLayer.add(
        this.add.rectangle(0, 0, 570, 620, 0x754a25, 0.18)
          .setStrokeStyle(12, 0x754a25, 1)
      );
    }

    this.inventoryLayer.add(this.add.text(0, -267, "حقيبة المزرعة  ·  INVENTORY", {
      fontFamily: "Arial", fontSize: "20px", color: "#fff1cf", fontStyle: "bold",
      stroke: "#4a2b16", strokeThickness: 5, align: "center"
    }).setOrigin(0.5));
    const close = this.add.text(230, -266, "✕", {
      fontFamily: "Arial", fontSize: "22px", color: "#f2fff1",
      backgroundColor: "rgba(78,151,98,0.68)", padding: { x: 8, y: 3 },
      stroke: "#17442d", strokeThickness: 1
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    close.on("pointerover", () => close.setScale(1.08));
    close.on("pointerout", () => close.setScale(1));
    close.on("pointerdown", () => this.closeInventory());
    this.inventoryLayer.add(close);

    this.inventoryTabs = this.add.container(0, -215);
    this.inventoryContent = this.add.container(0, -60);
    this.inventoryLayer.add([this.inventoryTabs, this.inventoryContent]);
    this.renderInventory();
  }

  closeInventory() {
    this.inventoryOpen = false;
    if (this.inventoryLayer) this.inventoryLayer.destroy(true);
    this.inventoryLayer = null;
    this.inventoryTabs = null;
    this.inventoryContent = null;
  }

  renderInventory() {
    if (!this.inventoryLayer || !this.inventoryTabs || !this.inventoryContent) return;
    this.inventoryTabs.removeAll(true);
    this.inventoryContent.removeAll(true);
    const locale = typeof window !== "undefined"
      ? window.localStorage.getItem("farmVsMonsters.language") || "ar"
      : "ar";
    const isArabic = locale === "ar";
    const tabSpecs = [
      ["plants", isArabic ? "النباتات" : "PLANTS", -100],
      ["resources", isArabic ? "الموارد" : "RESOURCES", 100]
    ];
    tabSpecs.forEach(([id, label, x]) => {
      const active = this.inventoryTab === id;
      const plate = this.add.rectangle(x, 0, 184, 40,
        active ? 0x75c58a : 0x9fe0a2, active ? 0.62 : 0.2)
        .setStrokeStyle(1, active ? 0xf2fff1 : 0xdffff0, active ? 0.9 : 0.58)
        .setInteractive({ useHandCursor: true });
      const text = this.add.text(x, 0, label, {
        fontFamily: "Arial", fontSize: "16px", color: "#f2fff1",
        fontStyle: "bold", stroke: "#17442d", strokeThickness: 1
      }).setOrigin(0.5);
      plate.on("pointerover", () => plate.setScale(1.035));
      plate.on("pointerout", () => plate.setScale(1));
      plate.on("pointerdown", () => {
        this.inventoryTab = id;
        this.renderInventory();
      });
      this.inventoryTabs.add([plate, text]);
    });

    const content = this.inventoryContent;
    const addText = (x, y, value, size = 15, color = "#51351e") => {
      content.add(this.add.text(x, y, value, {
        fontFamily: "Arial", fontSize: size + "px", color,
        fontStyle: "bold", align: "center", stroke: "#f5e8c9",
        strokeThickness: 1, wordWrap: { width: 145 }
      }).setOrigin(0.5));
    };

    if (this.inventoryTab === "plants") {
      const catalog = (this.studioPlants || []).map((asset) => ({
        id: asset.runtimeType || canonicalPlantId(asset.id),
        title: String(asset.name || asset.id),
        image: asset.textureKey,
        studioPlant: asset,
        config: { cost: Number(asset.combat?.energyCost) || 0 }
      }));
      const unlockedIds = catalog.map((plant) => plant.id);
      let selectedTypes = [];
      try {
        const stageKey = "farmVsMonsters.selectedPlants.stage." + this.stageNumber;
        const saved = JSON.parse(window.localStorage.getItem(stageKey) || "null");
        selectedTypes = Array.isArray(saved) ? saved.filter((id) => unlockedIds.includes(id)) : unlockedIds;
      } catch {
        selectedTypes = unlockedIds;
      }
      const selected = catalog.find((plant) => plant.id === this.inventorySelectedPlant) || catalog[0] || {
        id: "", title: isArabic ? "لا توجد نباتات مضافة" : "No plants added",
        image: "", config: { cost: 0 }
      };
      addText(0, -112, isArabic
        ? "مجموعتك الدائمة من النباتات — النباتات المفتوحة محفوظة بين الجولات"
        : "Your permanent plant collection — unlocked plants persist between battles", 13);

      catalog.forEach((plant, index) => {
        const col = index % 3;
        const row = Math.floor(index / 3);
        const x = -148 + col * 148;
        const y = -38 + row * 112;
        const unlocked = unlockedIds.includes(plant.id);
        const active = selectedTypes.includes(plant.id);
        const plantedCount = this.plants.filter((item) => item.alive && item.type === plant.id).length;
        const card = this.add.rectangle(x, y, 136, 102,
          plant.id === selected.id ? 0x9fe0a2 : 0x78b987, plant.id === selected.id ? 0.38 : 0.2)
          .setStrokeStyle(plant.id === selected.id ? 2 : 1,
            plant.id === selected.id ? 0xf2fff1 : 0xdffff0, plant.id === selected.id ? 0.96 : 0.62)
          .setInteractive({ useHandCursor: true });
        content.add(card);
        if (unlocked && this.textures.exists(plant.image)) {
          const sheet = Boolean(plant.studioPlant?.spriteSheet && plant.studioPlant.frameCount > 1);
          const icon = sheet
            ? this.add.sprite(x, y - 12, plant.image, 0).setDisplaySize(48, 48)
            : this.add.image(x, y - 12, plant.image).setDisplaySize(48, 48);
          content.add(icon);
        } else if (!unlocked && this.textures.exists("seed-card-locked")) {
          const lockedSource = this.textures.get("seed-card-locked").getSourceImage();
          const lockedScale = Math.min(88 / lockedSource.width, 72 / lockedSource.height);
          content.add(this.add.image(x, y - 12, "seed-card-locked")
            .setDisplaySize(lockedSource.width * lockedScale, lockedSource.height * lockedScale));
        } else {
          addText(x, y - 12, unlocked ? "✿" : "🔒", 25, "#7b4b2a");
        }
        addText(x, y + 27, plant.title, 12);
        addText(x, y + 43, unlocked
          ? (isArabic ? (active ? "ضمن شريط البذور" : "مفتوح") : (active ? "IN SEED BAR" : "UNLOCKED"))
          : (isArabic ? "مغلق" : "LOCKED"), 10,
          unlocked ? "#356b32" : "#8b3b2d");
        card.on("pointerover", () => card.setScale(1.035));
        card.on("pointerout", () => card.setScale(1));
        card.on("pointerdown", () => {
          this.inventorySelectedPlant = plant.id;
          this.renderInventory();
        });
        if (plantedCount > 0) {
          addText(x + 48, y - 37, "×" + plantedCount, 10, "#315c2c");
        }
      });

      const selectedUnlocked = unlockedIds.includes(selected.id);
      const selectedCount = this.plants.filter((item) => item.alive && item.type === selected.id).length;
      content.add(this.add.rectangle(0, 318, 426, 68, 0x4f9d68, 0.48)
        .setStrokeStyle(1, 0xf2fff1, 0.72));
      addText(-135, 301, selected.title, 15, "#fff4d9");
      addText(-135, 326, selectedUnlocked
        ? (isArabic ? "تكلفة الزراعة: " : "Plant cost: ") + selected.config.cost + (isArabic ? " طاقة" : " energy")
        : (isArabic ? "أكمل المرحلة المطلوبة لفتحها" : "Complete the required stage to unlock"), 11, "#fff4d9");
      addText(105, 301, isArabic ? "المزروع الآن" : "ON FIELD", 12, "#fff4d9");
      addText(105, 326, String(selectedCount), 19, "#fff4d9");
    } else {
      addText(0, -100, isArabic ? "مواردك الحالية في هذه المغامرة" : "Your current adventure resources", 16);
      const stats = [
        { label: isArabic ? "العملات الذهبية" : "GOLD COINS", value: this.coins.toLocaleString(), icon: "🪙" },
        { label: isArabic ? "الطاقة المتاحة" : "AVAILABLE ENERGY", value: String(this.energy), icon: "✦" },
        { label: isArabic ? "النباتات الحية" : "LIVING PLANTS", value: String(this.plants.filter((plant) => plant.alive).length), icon: "🌱" },
        { label: isArabic ? "الوحوش المهزومة" : "MONSTERS DEFEATED", value: String(this.totalDefeatedMonsters), icon: "★" }
      ];
      stats.forEach((stat, index) => {
        const x = index % 2 === 0 ? -112 : 112;
        const y = Math.floor(index / 2) * 142 + 5;
        content.add(this.add.rectangle(x, y, 205, 112, 0x9fe0a2, 0.22)
          .setStrokeStyle(1, 0xf2fff1, 0.62));
        addText(x, y - 29, stat.icon + "  " + stat.label, 12);
        addText(x, y + 18, stat.value, 25, "#6b421f");
      });
      addText(0, 265, isArabic
        ? "العملات محفوظة محلياً وتُمنح عند هزيمة الوحوش. الطاقة تخص المعركة الحالية."
        : "Coins are saved locally and earned by defeating monsters. Energy belongs to this battle.", 12);
    }
  }




  openSettingsMenu() {
    if (this.gameOver || this.isPaused || !this.scene.isActive()) return;
    this.isPaused = true;
    this.pauseGameAudio();
    this.scene.launch("PauseScene", { menuMode: "settings" });
    this.scene.pause();
  }

  pauseGame() {
    if (this.gameOver || this.isPaused || !this.scene.isActive()) return;
    if (this.scene.isActive("PauseScene")) return;

    this.isPaused = true;
    this.stopBackgroundMusic();
    this.pauseGameAudio();
    this.scene.launch("PauseScene");
    this.scene.pause();
  }

  pauseGameAudio() {
    const audioContext = this.sound && this.sound.context;
    if (!audioContext || audioContext.state !== "running" || typeof audioContext.suspend !== "function") return;
    audioContext.suspend().catch(() => {});
  }

  resumeFromPause() {
    if (!this.isPaused || this.gameOver) return;
    this.isPaused = false;
    this.resumeGameAudio();
  }

  bindInput() {
    this.keys = this.input.keyboard.addKeys({
      w: Input.Keyboard.KeyCodes.W, a: Input.Keyboard.KeyCodes.A,
      s: Input.Keyboard.KeyCodes.S, d: Input.Keyboard.KeyCodes.D,
      up: Input.Keyboard.KeyCodes.UP, down: Input.Keyboard.KeyCodes.DOWN,
      left: Input.Keyboard.KeyCodes.LEFT, right: Input.Keyboard.KeyCodes.RIGHT,
      space: Input.Keyboard.KeyCodes.SPACE, p: Input.Keyboard.KeyCodes.P
    });
    this.input.keyboard.on("keydown-P", this.pauseGame, this);
    this.events.once("shutdown", () => this.input.keyboard.off("keydown-P", this.pauseGame, this));
    this.input.on("pointermove", (pointer) => this.updatePlantingPreview(pointer));
    this.input.on("gameout", () => {
      this.plantingPreview?.clear();
      this.plantingPreviewCell = null;
      this.plantPlacementGhost?.setVisible(false);
    });
    this.input.on("pointerdown", (pointer) => {
      this.resumeGameAudio();
      if (this.battleMenuSuppressPointer) {
        this.battleMenuSuppressPointer = false;
        return;
      }
      if (this.battleMenuOpen) {
        this.closeBattleMenu();
        return;
      }
      if (this.collectingEnergyToken) {
        this.collectingEnergyToken = false;
        return;
      }
      if (this.audioMenuOpen || this.audioMenuDismissedOnPointerDown) {
        this.audioMenuDismissedOnPointerDown = false;
        return;
      }
      if (this.gameOver || this.storySequenceActive || this.inventoryOpen) return;
      const { col, row } = this.worldToGrid(pointer.x, pointer.y);
      if (row >= 0 && row < LANES && col >= 0 && col < COLUMNS) this.requestPlant(col, row);
    });
  }

  update(_time, delta) {
    if (this.gameOver || this.isPaused || this.collectionMenuOpen || this.inventoryOpen) return;
    if (this.isStudioHudEditorPreview) {
      // Editor mode is a stable composition, not a running combat simulation:
      // do not spawn monsters, advance waves, or retain transient battle prompts.
      this.messageText?.setText("");
      return;
    }
    // Phaser can produce a non-finite or negative frame delta during unusual
    // tab visibility/resume transitions. Never pass that into combat rules.
    const deltaMs = Number.isFinite(delta) ? Math.max(0, delta) : 0;
    const dt = deltaMs / 1000;
    this.elapsedBattleMs += deltaMs;
    this.updateSeedPacketCooldowns(deltaMs);
    if (this.storySequenceActive) {
      this.refreshHud();
      return;
    }
    this.combatClockMs += deltaMs;
    this.handleControls(dt);
    // Studio groups are the only source of monster spawn timing and counts.
    const groups = this.getStageWaveEntries(this.wave);
    const intermissionBeforeStep = this.waveIntermissionMs;
    this.waveIntermissionMs = Math.max(0, this.waveIntermissionMs - deltaMs);
    const groupDeltaMs = Math.max(0, deltaMs - intermissionBeforeStep);
    const groupStep = resolveStageMonsterGroupSpawnStep({
      groups,
      progress: this.stageWaveGroupProgress,
      elapsedMs: this.stageWaveElapsedMs,
      deltaMs: groupDeltaMs
    });
    this.stageWaveElapsedMs = groupStep.elapsedMs;
    this.stageWaveGroupProgress = groupStep.progress;
    for (const due of groupStep.dueSpawns) {
      const stageEntry = groups[due.groupIndex];
      if (this.spawnMonster(this.spawnedThisWave, stageEntry)) {
        this.spawnedThisWave += 1;
        this.totalSpawnedMonsters += 1;
      }
    }
    this.updatePlants(deltaMs);
    this.updateMonsters(dt, deltaMs);
    if (this.gameOver) return;
    this.monsterEvents?.update(deltaMs);
    if (this.storySequenceActive || this.gameOver) {
      this.refreshHud();
      return;
    }
    // A farmhouse breach can end the run inside updateMonsters; stop this
    // frame immediately so projectiles, wave logic, and HUD do not advance.
    if (this.gameOver) return;
    this.updateDepthSorting();
    this.updateProjectiles(dt);
    this.updateMonsterProjectiles(dt);
    this.checkWaveProgress();
    this.refreshHud();
  }

  showWaveAnnouncement(wave) {
    if (!this.waveBanner || !this.waveBannerTitle || !this.waveBannerSubtitle) return;
    const locale = typeof window !== "undefined"
      ? window.localStorage.getItem("farmVsMonsters.language") || "ar"
      : "ar";
    const majorWave = wave >= 4;
    const title = locale === "ar" ? "الموجة " + wave : "WAVE " + wave;
    const subtitles = locale === "ar"
      ? {
          1: "استعدوا! الوحوش تقترب",
          2: "موجة جديدة قادمة",
          3: "الهجوم يشتد!",
          4: "تحذير: وحش سريع ينضم للهجوم!",
          5: "تحذير: المدرع الثقيل قادم!"
        }
      : {
          1: "GET READY! MONSTERS APPROACH",
          2: "A NEW WAVE IS COMING",
          3: "THE ATTACK IS INTENSIFYING!",
          4: "WARNING: A FAST SCOUT JOINS!",
          5: "WARNING: ARMOURED BRUTE INCOMING!"
        };
    this.waveBannerTitle.setText(title);
    this.waveBannerSubtitle.setText(subtitles[wave] || (locale === "ar" ? "استعدوا للدفاع!" : "PREPARE YOUR DEFENCE!"));
    this.tweens.killTweensOf(this.waveBanner);
    this.waveBanner.setVisible(true).setAlpha(0).setScale(0.82);
    this.tweens.add({
      targets: this.waveBanner,
      alpha: 1,
      scale: 1,
      duration: 260,
      ease: "Back.Out",
      hold: 1450,
      yoyo: true,
      onComplete: () => {
        if (this.waveBanner?.active) this.waveBanner.setVisible(false);
      }
    });
  }

  // Sort world characters by their ground position: lower screen Y is
  // farther away, while larger screen Y must render in front.
  getSeedPacketCooldownRemaining(type) {
    return Math.max(0, this.seedPacketCooldowns?.get(type) || 0);
  }

  updateSeedPacketCooldowns(deltaMs) {
    if (!this.seedPacketCooldowns?.size) return;
    for (const [type, remaining] of this.seedPacketCooldowns) {
      const next = Math.max(0, remaining - deltaMs);
      if (next === 0) this.seedPacketCooldowns.delete(type);
      else this.seedPacketCooldowns.set(type, next);
    }
  }

  updateDepthSorting() {
    const depthForY = (y) => 10 + y / 1000;
    for (const plant of this.plants) {
      if (plant.alive && plant.view && plant.view.active) {
        plant.view.setDepth(depthForY(plant.y + 2));
      }
    }
    for (const monster of this.monsters) {
      if (!monster.alive || !monster.view || !monster.view.active) continue;
      monster.view.setDepth(depthForY(monster.y));
    }
    if (this.caveman && this.caveman.active) {
      // The farmer sprite uses origin (0.5, 1), so the container Y is the
      // actual foot/ground contact point. Sort it against monsters using
      // that same ground coordinate: farther up-screen renders behind,
      // farther down-screen renders in front. Do not offset the farmer's Y.
      this.caveman.setDepth(depthForY(this.caveman.y));
    }
  }

  handleControls(dt) {
    let dx = 0; let dy = 0;
    if (this.keys.a.isDown || this.keys.left.isDown) dx -= 1;
    if (this.keys.d.isDown || this.keys.right.isDown) dx += 1;
    if (this.keys.w.isDown || this.keys.up.isDown) dy -= 1;
    if (this.keys.s.isDown || this.keys.down.isDown) dy += 1;
    if (!this.plantingTarget && !this.returnTarget && !this.farmerPlanting && (dx !== 0 || dy !== 0)) {
      this.caveman.x = PhaserMath.Clamp(this.caveman.x + dx * 115 * dt, 105, 1010);
      this.caveman.y = PhaserMath.Clamp(this.caveman.y + dy * 115 * dt, this.laneYs[0] - 22, this.laneYs[LANES - 1] + 22);
      this.farmerForceIdleFrame = false;
      if (dx !== 0) this.facing = Math.sign(dx);
      this.caveman.scaleX = this.facing;
    }
    this.updatePlantingMovement(dt);
    this.updateReturnMovement(dt);
    this.farmerWantsToRun = Boolean(
      this.plantingTarget || this.returnTarget || dx !== 0 || dy !== 0
    );
    this.setFarmerAnimation(
      this.plantingTarget
        ? "farmer-walk"
        : (this.farmerWantsToRun ? "farmer-run" : "farmer-idle")
    );
    if (Input.Keyboard.JustDown(this.keys.space)) {
      if (this.farmerPlanting || this.plantingTarget || this.returnTarget) return;
      if (this.livingPlantCount() > 0) this.setMessage("Your defensive plants are holding the lane. The farmer cannot attack yet.");
      else if (this.hasPlantedDefender) this.clubAttack();
      else this.setMessage("Plant a defensive blocker first. The emergency club is a backup defense.");
    }
  }

  requestPlant(col, row) {
    if (this.gameOver) return;
    // Uprooting is a direct player action and must remain available even while
    // the farmer is walking back from a previous planting animation.
    // Check the occupied cell before applying movement/action locks.
    const existingPlant = this.plants.find((plant) => plant.alive && plant.col === col && plant.row === row);
    if (existingPlant) {
      this.uprootPlant(existingPlant);
      return;
    }
    this.farmerForceIdleFrame = false;
    if (this.plantingTarget || this.returnTarget || this.farmerPlanting) {
      this.setMessage("The caveman must finish his current action before moving again.");
      return;
    }
    if (!this.selectedPlant) { this.setMessage("Choose a plant card first."); return; }
    const studioPlant = this.studioPlantsByType?.[this.selectedPlant] || null;
    const plantConfig = studioPlant ? {
      cost: Number(studioPlant.combat?.energyCost) || 0,
      seedPacketRechargeMs: Number(studioPlant.combat?.cooldownMs) || 0
    } : null;
    if (this.getSeedPacketCooldownRemaining(this.selectedPlant) > 0) {
      this.setMessage("This seed packet is recharging. Wait for it to recover.");
      return;
    }
    if (!plantConfig) {
      this.setMessage("This plant is not available yet: " + this.selectedPlant + ".");
      return;
    }
    if (this.energy < plantConfig.cost) {
      this.setMessage("Not enough energy to plant " + this.selectedPlant + ".");
      return;
    }
    const { x, y } = this.plantingCellCenter(col, row);
    // Store the route in board coordinates, not as a straight screen-space
    // diagonal. The board is perspective-warped, so screen-space lerping makes
    // the farmer appear to float above the soil while changing rows.
    const startBoard = this.boardCoordinates(this.caveman.x, this.caveman.y);
    const targetBoard = this.boardCoordinates(x, y);
    const routeLength = Math.hypot(
      (targetBoard.u - startBoard.u) * this.gridWidth,
      (targetBoard.v - startBoard.v) * this.gridHeight
    );
    this.plantingTarget = {
      col, row, x, y, type: this.selectedPlant,
      startU: startBoard.u, startV: startBoard.v,
      startX: this.caveman.x, startY: this.caveman.y, startFacing: this.facing,
      targetU: targetBoard.u, targetV: targetBoard.v,
      routeLength: Math.max(routeLength, 1), progress: 0
    };
    this.setFarmerAnimation("farmer-walk");
    this.facing = x >= this.caveman.x ? 1 : -1;
    this.caveman.scaleX = this.facing;
    this.setMessage("The caveman is walking to the selected soil cell...");
  }

  updatePlantingMovement(dt) {
    if (!this.plantingTarget) return;
    const target = this.plantingTarget;
    // Walk across the calibrated board surface. Bilinear board mapping keeps
    // the feet on the perspective soil plane instead of cutting through it
    // along a straight screen-space line.
    target.progress = Math.min(1, target.progress + (320 * dt) / target.routeLength);
    const u = PhaserMath.Linear(target.startU, target.targetU, target.progress);
    const v = PhaserMath.Linear(target.startV, target.targetV, target.progress);
    const position = this.boardPoint(u, v);
    this.caveman.setPosition(position.x, position.y);
    this.playFarmerFootsteps(dt);
    const horizontalDirection = target.x - this.caveman.x;
    if (Math.abs(horizontalDirection) > 0.5) {
      this.facing = Math.sign(horizontalDirection);
      this.caveman.scaleX = this.facing;
    }
    if (target.progress < 1) return;

    this.caveman.setPosition(target.x, target.y);
    this.plantingTarget = null;
    this.plantSelected(target.col, target.row, target.type, { x: target.startX, y: target.startY, facing: target.startFacing });
  }

  updateReturnMovement(dt) {
    if (!this.returnTarget) return;
    const target = this.returnTarget;
    const dx = target.x - this.caveman.x;
    const dy = target.y - this.caveman.y;
    const distance = Math.hypot(dx, dy);
    if (distance <= 5) {
      this.caveman.setPosition(target.x, target.y);
      this.returnTarget = null;
      if (Number.isFinite(target.facing)) {
        this.facing = target.facing;
        this.caveman.scaleX = this.facing;
      }
      this.farmerForceIdleFrame = true;
      // Finish on the exact original idle frame, not the final frame of the planting/run sheets.
      if (this.cavemanVisual && this.cavemanVisual.active) {
        this.cavemanVisual.stop();
        this.cavemanVisual.setTexture("farmer-idle", 0);
        this.normalizeFarmerFrame();
      }
      this.setFarmerAnimation("farmer-idle");
      this.setMessage("The caveman is back at his starting position.");
      return;
    }
    this.playFarmerFootsteps(dt);
    const step = Math.min(distance, CAVEMAN_RETURN_SPEED * dt);
    this.caveman.x += (dx / distance) * step;
    this.caveman.y += (dy / distance) * step;
    if (dx !== 0) {
      this.facing = Math.sign(dx);
      this.caveman.scaleX = this.facing;
    }
  }

  recordCombatEvent(type, payload) {
    this.combatEventLog = appendCombatEvent(this.combatEventLog, {
      tick: Math.max(0, Math.floor(this.combatClockMs)),
      type,
      payload
    });
  }

  plantSelected(col, row, type, returnPosition = null) {
    if (this.gameOver) return;
    const studioPlant = this.studioPlantsByType?.[type] || null;
    if (!studioPlant) return;
    const stagePlantEntry = this.stagePlantEntries.find(entry => (canonicalPlantId(entry.id)) === type);
    if (this.stagePlantRosterConfigured && (!stagePlantEntry || stagePlantEntry.unlocked === false)) {
      this.setMessage(stagePlantEntry
        ? "هذه النبتة مقفولة في إعدادات المرحلة. افتحها من استديو إدارة نباتات المراحل."
        : "هذه النبتة غير موجودة في تشكيلة المرحلة. أضفها من استديو إدارة نباتات المراحل.");
      return;
    }
    if (stagePlantEntry && this.plants.filter(plant => plant.type === type).length >= stagePlantEntry.count) {
      this.setMessage("وصلت إلى الحد الأقصى لهذه النبتة في المرحلة: " + stagePlantEntry.count + ".");
      return;
    }
    const placement = resolvePlantPlacement({
      energy: this.energy,
      plants: this.plants,
      type,
      col,
      row,
      columns: COLUMNS,
      rows: LANES,
      customConfig: studioPlant ? { plantingEnergyCost: studioPlant.combat.energyCost, hp: studioPlant.combat.hp } : null
    });
    if (!placement.ok) {
      this.setMessage("Planting cancelled: this cell is no longer available.");
      return;
    }
    this.recordCombatEvent("plant_placed", { type, col, row });
    const studioProfile = studioPlant.combat;
    const config = {
      cost: Number(studioProfile.energyCost) || 0,
      plantingEnergyCost: Number(studioProfile.energyCost) || 0,
      seedPacketRechargeMs: Number(studioProfile.cooldownMs) || 0,
      hp: Number(studioProfile.hp) || 1,
      cooldownMs: Number(studioProfile.cooldownMs) || 0,
      projectileDamage: Number(studioProfile.damage) || 0,
      projectileSpeed: Number(studioProfile.projectileSpeed) || 0,
      projectileCollisionRadius: Number(studioProfile.projectileCollisionRadius) || 24,
      productionInterval: Number(studioProfile.energyIntervalMs) || 0,
      energy: Number(studioProfile.energyAmount) || 0
    };
    this.energy = placement.energy;
    this.seedPacketCooldowns.set(type, config.seedPacketRechargeMs);
    this.farmerPlanting = true;
    const cellCenter = this.plantingCellCenter(col, row);
    const x = cellCenter.x;
    const y = cellCenter.y;
    const plant = {
      ...placement.plant,
      x, y,
      maxHp: Math.max(1, Number(config.hp) || Number(placement.plant.hp) || 1),
      cooldown: 0,
      productionTimer: studioProfile.mode === "energy" ? config.productionInterval : undefined,
      productionCount: 0,
      studioPlant,
      view: this.drawCatalogPlant(type, x, y, row)
    };
    const idleProfile = getPlantAnimationProfile(type)?.idle;
    if (plant.view?.active && idleProfile?.loop) {
      plant.idleBaseScaleX = plant.view.scaleX || 1;
      plant.idleBaseScaleY = plant.view.scaleY || 1;
      plant.idlePhaseMs = ((col * 137) + (row * 223)) % Math.max(1, idleProfile.durationMs);
    }
    this.plants.push(plant);
    // A successful placement consumes the active selection so the card and
    // target-cell preview return to their neutral state.
    this.selectedPlant = null;
    this.refreshPlantCardSelection();
    this.playPlantingArrivalEffect(x, y, row, plant.view);
    this.startEntityEffects(plant, this.effectIdsForPlantType(type), plant.view, 1);
    this.totalPlantsPlanted += 1;
    if (studioProfile.mode === "blocker" || studioProfile.blocksMonsters === true) this.hasPlantedDefender = true;
    this.playPlantSound();
    this.updateEmergencyMode();

    // The dedicated planting sprite sheet supplies the bend and recovery.
    // Do not scale the whole character container: that changes apparent body
    // size and foot placement between animation states.

    // Do not let the return movement overlap the planting pose. Start the
    // sprint only after the planting animation has completed and the farmer
    // has returned to his normal upright posture.
    const safePosition = returnPosition || this.lanePoint(-this.gridWidth / 2 - 48, row);
    this.returnTarget = null;
    const beginReturnSprint = () => {
      if (!this.caveman?.active || this.gameOver) return;
      this.farmerPlanting = false;
      this.caveman.setScale(1);
      this.returnTarget = { x: safePosition.x, y: safePosition.y, facing: safePosition.facing };
      this.farmerWantsToRun = true;
      this.setFarmerAnimation("farmer-run");
    };

    // The vector fallback has no animation sprite. It must still complete
    // the planting trip instead of dereferencing a missing cavemanVisual.
    if (this.cavemanVisual?.active && this.anims.exists("farmer-plant")) {
      this.playFarmerAction("farmer-plant", beginReturnSprint);
    } else {
      beginReturnSprint();
    }

    this.setMessage((studioPlant.name || studioPlant.nameAr || "Plant") + " planted.");
  }

  playPlantingArrivalEffect(x, y, row, plantView = null) {
    // A short, pooled-by-lifetime planting flourish. It is deliberately
    // independent of the plant sprite and never changes gameplay transforms.
    const baseDepth = Number.isFinite(plantView?.depth) ? plantView.depth : 34 + row * 0.01;
    const items = [];
    const keep = (item, depth = baseDepth) => {
      if (!item) return null;
      item.setDepth?.(depth);
      items.push(item);
      return item;
    };
    const glow = keep(this.add.ellipse(x, y + 5, 116, 34, 0xffd75e, 0.34), baseDepth - 0.04);
    const innerGlow = keep(this.add.ellipse(x, y + 3, 62, 18, 0xfff6bd, 0.62), baseDepth - 0.03);
    const beam = keep(this.add.rectangle(x, y - 104, 42, 218, 0xffef9a, 0.17), baseDepth - 0.02);
    const beamCore = keep(this.add.rectangle(x, y - 102, 12, 210, 0xffffff, 0.22), baseDepth - 0.01);
    const rings = [0, 1, 2].map((index) => {
      const ring = keep(this.add.ellipse(x, y + 5, 58 + index * 34, 18 + index * 9, 0xffffff, 0));
      ring.setStrokeStyle(2 + (index === 0 ? 1 : 0), index === 1 ? 0xfff2a6 : 0xffd65a, 0.9 - index * 0.18);
      ring.setScale(0.35);
      return ring;
    });
    const sparkles = [];
    for (let index = 0; index < 8; index += 1) {
      const angle = (Math.PI * 2 * index) / 8;
      const radius = 30 + (index % 3) * 13;
      const star = keep(this.add.star(
        x + Math.cos(angle) * radius,
        y - 12 + Math.sin(angle) * radius * 0.48,
        4, 2, 7, 0xfff6c4, 0.96
      ), baseDepth + 0.02);
      star.setScale(0.25);
      sparkles.push(star);
    }
    const leaves = [];
    for (let index = 0; index < 4; index += 1) {
      const side = index % 2 === 0 ? -1 : 1;
      const leaf = keep(this.add.ellipse(
        x + side * (18 + Math.floor(index / 2) * 17),
        y - 18 - Math.floor(index / 2) * 19,
        8, 17, index % 2 ? 0x9cdb42 : 0x6fbd35, 0.95
      ), baseDepth + 0.03);
      leaf.setRotation(side * (0.55 + index * 0.12));
      leaf.setScale(0.25);
      leaves.push(leaf);
    }

    this.tweens.add({
      targets: [glow, innerGlow],
      scaleX: { from: 0.45, to: 1.25 },
      scaleY: { from: 0.45, to: 1.15 },
      alpha: { from: 0.7, to: 0 },
      duration: 760,
      ease: "Cubic.Out"
    });
    this.tweens.add({
      targets: [beam, beamCore],
      scaleY: { from: 0.08, to: 1 },
      alpha: { from: 0, to: 0 },
      duration: 680,
      ease: "Cubic.Out"
    });
    this.tweens.add({
      targets: rings,
      scaleX: { from: 0.35, to: 1.55 },
      scaleY: { from: 0.35, to: 1.4 },
      alpha: { from: 0.9, to: 0 },
      duration: 820,
      ease: "Cubic.Out"
    });
    this.tweens.add({
      targets: sparkles,
      scale: { from: 0.25, to: 1.15 },
      alpha: { from: 1, to: 0 },
      y: "-=24",
      duration: 720,
      stagger: 24,
      ease: "Cubic.Out"
    });
    this.tweens.add({
      targets: leaves,
      scale: { from: 0.25, to: 1 },
      alpha: { from: 0.95, to: 0 },
      y: "-=30",
      rotation: "+=1.1",
      duration: 780,
      stagger: 35,
      ease: "Cubic.Out"
    });
    this.time.delayedCall(900, () => {
      for (const item of items) {
        if (item?.active) item.destroy();
      }
    });
  }

  addGroundContactShadow(view, width = 64, height = 18, alpha = 0.2) {
    if (!view?.active) return null;
    try {
      // One lightweight, flattened contact ellipse per actor. It is inserted
      // before the artwork so it follows lane sorting without covering the sprite.
      const shadow = this.add.ellipse(0, 3, width * 0.78, height * 0.45, 0x20180f, alpha * 0.55);
      view.add(shadow);
      return shadow;
    } catch {
      return null;
    }
  }

  registerStudioGridSheet(textureKey, rows = 3, columns = 3) {
    if (!this.textures.exists(textureKey)) return false;
    const texture = this.textures.get(textureKey);
    const source = texture.getSourceImage();
    const rowCount = Number(rows), columnCount = Number(columns);
    if (!source?.width || !source?.height || !Number.isInteger(rowCount) || !Number.isInteger(columnCount) ||
        rowCount < 1 || columnCount < 1 || rowCount * columnCount > 100) return false;
    const frames = getSpriteFrameRectangles(source.width, source.height, rowCount, columnCount);
    for (const frame of frames) {
      const name = String(frame.index);
      const existing = texture.has(name) ? texture.get(name) : null;
      // Image textures can already contain a numeric/default frame spanning the
      // complete sheet. Never trust its name alone: replace it unless its crop
      // exactly matches the expected cell, otherwise Phaser renders all cells
      // on top of one another instead of a single animation frame.
      if (existing && (existing.cutX !== frame.x || existing.cutY !== frame.y ||
          existing.cutWidth !== frame.width || existing.cutHeight !== frame.height)) {
        texture.remove(name);
      }
      if (!texture.has(name)) texture.add(name, 0, frame.x, frame.y, frame.width, frame.height);
      const registered = texture.get(name);
      if (!registered || registered.cutX !== frame.x || registered.cutY !== frame.y ||
          registered.cutWidth !== frame.width || registered.cutHeight !== frame.height) return false;
    }
    return true;
  }

  registerThreeByThreeSheet(textureKey) {
    if (!this.textures.exists(textureKey)) return false;
    const texture = this.textures.get(textureKey);
    const source = texture.getSourceImage();
    if (!source?.width || !source?.height) return false;

    // Match Mango's proven crop method: calculate each cell edge from the
    // actual source dimensions. This also handles dimensions not divisible by 3.
    for (let index = 0; index < 9; index += 1) {
      const column = index % 3;
      const row = Math.floor(index / 3);
      const frameX = Math.floor((column * source.width) / 3);
      const frameY = Math.floor((row * source.height) / 3);
      const nextFrameX = Math.floor(((column + 1) * source.width) / 3);
      const nextFrameY = Math.floor(((row + 1) * source.height) / 3);
      const frameName = String(index);
      if (!texture.has(frameName)) {
        texture.add(frameName, 0, frameX, frameY, nextFrameX - frameX, nextFrameY - frameY);
      }
    }
    return true;
  }

  playStudioSkeletalRig(rig, clipId, onComplete = null) {
    const clip = rig?.profile?.clips?.find((entry) => entry.id === clipId);
    if (!clip || !rig.root?.active) return false;
    rig._animationEvent?.remove?.();
    if (!rig._animationController) {
      rig._animationController = createSkeletalAnimationController(rig.profile, clipId, {
        onEvent: (event, activeClipId) => {
          // Expose authored Studio timeline events to battle systems (projectiles,
          // hit reactions, footsteps, sounds) without coupling the rig editor to
          // a specific gameplay action.
          this.events.emit("studio-skeletal-event", {
            rig,
            event,
            clipId: activeClipId
          });
        }
      });
    } else if (rig._animationController.state === clipId) {
      rig._animationController.restart();
    } else {
      rig._animationController.setState(clipId, 140);
    }
    rig._activeClipId = clipId;
    rig.applyPose(rig._animationController.getPose());
    let previousAt = this.time.now;
    const event = this.time.addEvent({
      delay: 16,
      loop: true,
      callback: () => {
        if (!rig.root?.active) { event.remove(); return; }
        const now = this.time.now;
        const delta = Math.max(0, Math.min(80, now - previousAt));
        previousAt = now;
        rig.applyPose(rig._animationController.update(delta));
        if (onComplete && rig._animationController.elapsedMs >= clip.durationMs) {
          event.remove();
          rig._animationEvent = null;
          rig._activeClipId = null;
          onComplete();
        } else if (!clip.loop && rig._animationController.elapsedMs >= clip.durationMs) {
          event.remove();
          rig._animationEvent = null;
          rig._activeClipId = null;
        }
      }
    });
    rig._animationEvent = event;
    if (!rig._destroyListenerRegistered) {
      rig._destroyListenerRegistered = true;
      rig.root.once("destroy", () => {
        rig._animationEvent?.remove?.();
        rig._animationEvent = null;
        rig._activeClipId = null;
      });
    }
    return true;
  }

  stopStudioSkeletalRig(rig, frozen = false) {
    if (!rig) return;
    rig._animationEvent?.remove?.();
    rig._animationEvent = null;
    rig._activeClipId = frozen ? "frozen" : null;
  }

  getStudioRigAttachmentWorld(rig, parentView, attachmentId) {
    if (!rig || !parentView?.active) return null;
    const point = rig.getAttachment(attachmentId);
    if (!point) return null;
    return transformRigPointToWorld(point, parentView);
  }

  getStudioRigHitboxesWorld(rig, parentView, kind) {
    if (!rig || !parentView?.active) return [];
    return rig.profile.hitboxes.filter((item) => item.kind === kind).map((profile) =>
      transformRigHitboxToWorld(rig.getHitbox(profile.id), parentView)
    );
  }

  getStudioRigHitboxWorld(rig, parentView, kind) {
    return this.getStudioRigHitboxesWorld(rig, parentView, kind)[0] || null;
  }

  studioOrientedHitboxesOverlap(a, b) {
    return convexPolygonsOverlap(a, b);
  }

  studioProjectileHitsMonster(shot, monster, projectileX, projectileY) {
    if (!monster?.studioRig) return true;
    const hurtboxes = this.getStudioRigHitboxesWorld(monster.studioRig, monster.view, "hurt");
    if (!hurtboxes.length) return true;
    const radius = Math.max(2, Number(shot.collisionRadius) || 8);
    return hurtboxes.some((hurt) => circleIntersectsConvexPolygon(
      { x: projectileX, y: projectileY, radius },
      hurt.points
    ));
  }

  studioRigHitboxesOverlap(attackerRig, attackerView, targetRig, targetView) {
    const attacks = this.getStudioRigHitboxesWorld(attackerRig, attackerView, "attack");
    const hurts = this.getStudioRigHitboxesWorld(targetRig, targetView, "hurt");
    if (!attacks.length || !hurts.length) return true;
    return attacks.some((attack) => hurts.some((hurt) => this.studioOrientedHitboxesOverlap(attack, hurt)));
  }

  applyStudioPlantAtlasFrameAnchor(artwork, studioPlant) {
    if (!artwork?.active || !Array.isArray(studioPlant?.atlasFrames) || !studioPlant.atlasFrames.length) return;
    const anchor = getStudioAtlasFrameAnchor(studioPlant, artwork.frame?.name);
    artwork.setOrigin(anchor.x, anchor.y);
  }

  drawStudioCatalogPlant(studioPlant, x, y, row = 2) {
    const textureKey = studioPlant.textureKey || "studio-plant-published-" + studioPlant.id;
    const container = this.add.container(x, y).setDepth(11);
    const perspectiveScale = getLanePerspectiveScale(this.laneYs, row);
    const sizeFactor = PhaserMath.Clamp((Number(studioPlant.combat?.sizePercent) || 100) / 100, 0.25, 10);
    const characterFitSize = REFERENCE_CELL_SIZE * CHARACTER_CELL_OCCUPANCY * perspectiveScale * sizeFactor;
    const height = characterFitSize;
    const maxWidth = characterFitSize;
    this.addGroundContactShadow(container, Math.min(92 * perspectiveScale * sizeFactor, 132), 22 * perspectiveScale, 0.2);
    if (studioPlant.rigProfile || this.textures.exists(textureKey)) {
      const rigCanvas = studioPlant.rigProfile?.canvas;
      if (rigCanvas?.width > 0 && rigCanvas?.height > 0) {
        const baseScale = calculateUniformFitScale(rigCanvas.width, rigCanvas.height, { fitWidth: maxWidth, fitHeight: height });
        const displayWidth = rigCanvas.width * baseScale;
        const displayHeight = rigCanvas.height * baseScale;
        container.setData("studioCharacterBounds", { x: 0, y: -displayHeight / 2 + 2, width: displayWidth, height: displayHeight });
      }
      let rigRendered = false;
      if (studioPlant.pvzRigProfile?.rig && this.textures.exists(textureKey)) {
        let pvzRig = null;
        try {
          const profile = studioPlant.pvzRigProfile;
          const source = profile.sourceImage;
          const image = this.textures.get(textureKey).getSourceImage();
          const cropped = document.createElement("canvas");
          cropped.width = source.width;
          cropped.height = source.height;
          const context = cropped.getContext("2d");
          if (!context) throw new Error("Unable to create PVZ plant source canvas.");
          context.drawImage(image, source.offsetX, source.offsetY, source.width, source.height, 0, 0, source.width, source.height);
          const definition = profile.animations?.idle || createCutoutRigDefinition(profile.rig, "idle", { locomotion: { stridePx: 0 } });
          this.studioPvzRigSequence = (this.studioPvzRigSequence || 0) + 1;
          const rigTextureKey = "studio-plant-pvz-" + studioPlant.id + "-" + this.studioPvzRigSequence;
          pvzRig = PVZCutoutRig.make(this, rigTextureKey, cropped, definition);
          const pad = Number(profile.rig.pad) || 8;
          const root = profile.rig.root?.pivot || { x: source.width / 2, y: source.height };
          const outputWidth = source.width + pad * 2;
          const outputHeight = source.height + pad * 2;
          const rigScale = calculateUniformFitScale(outputWidth, outputHeight, { fitWidth: maxWidth, fitHeight: height });
          const displayWidth = outputWidth * rigScale;
          const displayHeight = outputHeight * rigScale;
          container.setData("studioCharacterBounds", { x: 0, y: -displayHeight / 2 + 2, width: displayWidth, height: displayHeight });
          pvzRig.sprite
            .setOrigin((pad + root.x) / outputWidth, (pad + root.y) / outputHeight)
            .setPosition(0, 2)
            .setScale(rigScale)
            .setData("studioPlantArtwork", true)
            .setData("studioPlantSpriteSheet", false)
            .setData("studioPlantPvzRig", true);
          container.add(pvzRig.sprite);
          container.setData("studioPvzRig", pvzRig);
          container.setData("studioPvzRigProfile", profile);
          const electricFx = attachElectricTreePlantFX(this, pvzRig.sprite, profile);
          if (electricFx) container.setData("studioPvzFx", electricFx);
          rigRendered = true;
        } catch (error) {
          console.warn("Studio PVZ plant rig unavailable; preserving image fallback:", studioPlant.id, error);
          pvzRig?.destroy();
        }
      }
      if (!rigRendered && studioPlant.rigProfile && studioPlant.rigPartTextures) {
        try {
          const rig = createPhaserSkeletalRig(this, studioPlant.rigProfile, studioPlant.rigPartTextures);
          const canvas = rig.profile.canvas;
          const uniformScale = calculateUniformFitScale(canvas.width, canvas.height, { fitWidth: maxWidth, fitHeight: height });
          const displayWidth = canvas.width * uniformScale;
          const displayHeight = canvas.height * uniformScale;
          container.setData("studioCharacterBounds", { x: 0, y: -displayHeight / 2 + 2, width: displayWidth, height: displayHeight });
          rig.root.setPosition(-displayWidth / 2, -canvas.height / 2 - displayHeight / 2 + 2);
          rig.root.setScale(uniformScale);
          container.add(rig.root);
          container.setData("studioSkeletalRig", rig);
          const idleClip = resolveSkeletalIdleClip(rig.profile) || rig.profile.clips[0];
          if (idleClip) this.playStudioSkeletalRig(rig, idleClip.id);
          rigRendered = true;
        } catch (error) {
          console.warn("Studio plant skeletal rig unavailable; preserving Sprite Sheet fallback:", studioPlant.id, error);
        }
      }
      if (!rigRendered && this.textures.exists(textureKey)) {
        const hasAtlasFrames = Boolean(Array.isArray(studioPlant.atlasFrames) && studioPlant.atlasFrames.length);
        const sheet = hasAtlasFrames || Boolean(studioPlant.spriteSheet);
        const frame = this.textures.getFrame(textureKey, sheet ? getStudioAtlasFrameName(studioPlant) : undefined);
        const visibleFrameSize = hasAtlasFrames ? getStudioAtlasVisibleFrameSize(studioPlant, "idle") : null;
        const artworkFitWidth = visibleFrameSize?.width || frame.realWidth;
        const artworkFitHeight = visibleFrameSize?.height || frame.realHeight;
        const uniformScale = calculateUniformFitScale(artworkFitWidth, artworkFitHeight, { fitWidth: maxWidth, fitHeight: height });
        const width = artworkFitWidth * uniformScale;
        const displayHeight = artworkFitHeight * uniformScale;
        container.setData("studioCharacterBounds", { x: 0, y: -displayHeight / 2 + 2, width, height: displayHeight });
        const idleFrame = getStudioAtlasFrameName(studioPlant, Number(studioPlant.animationProfile?.idle?.startFrame ?? 0));
        // Anchor every plant artwork at its planting point so attack recoil,
        // squash/stretch, and rotation never make the roots slide off the cell.
        const artwork = sheet
          ? this.add.sprite(0, 2, textureKey, idleFrame).setOrigin(0.5, 1).setScale(uniformScale)
          : this.add.image(0, 2, textureKey).setOrigin(0.5, 1).setDisplaySize(width, displayHeight);
        artwork.setData("studioPlantSprite", sheet);
        artwork.setData("studioPlantArtwork", true);
        artwork.setData("studioPlantSpriteSheet", sheet);
        if (sheet && hasAtlasFrames) {
          const applyFrameAnchor = () => this.applyStudioPlantAtlasFrameAnchor(artwork, studioPlant);
          applyFrameAnchor();
          artwork.on("animationstart", applyFrameAnchor);
          artwork.on("animationupdate", applyFrameAnchor);
          artwork.on("animationcomplete", applyFrameAnchor);
        }
        if (sheet) {
          const idleAnimationKey = "studio-plant-" + studioPlant.id + "-state-idle";
          if (!this.playStudioAnimationState(container, studioPlant, "plant", "idle")) {
            const fallbackIdleKey = "studio-" + studioPlant.id + "-idle";
            if (this.anims.exists(fallbackIdleKey)) artwork.play(fallbackIdleKey);
          }
        }
        container.add(artwork);
      }
    }
    container.setScale(studioPlant.flipX ? -1 : 1, 1);
    container.setData("studioPlantId", studioPlant.id);
    container.setData("studioBehavior", studioPlant.combat.mode);
    this.tweens.add({ targets: container, scaleY: 1.025, duration: 1450, ease: "Sine.easeInOut", yoyo: true, repeat: -1 });
    return container;
  }

  drawCatalogPlant(type, x, y, row = 2) {
    const studioPlant = this.studioPlantsByType?.[type];
    if (!studioPlant) return null;
    return this.drawStudioCatalogPlant(studioPlant, x, y, row);
  }

  applyFxKitRootMotion(entity, asset, deltaMs = 0, amplitude = 0.25) {
    const target = entity?.view;
    const move = asset?.fxProfile?.profile?.move;
    if (!target?.active || !move) return;
    let state = entity.fxKitRootMotion;
    if (!state || state.target !== target) {
      const base = { rotation: target.rotation, scaleX: target.scaleX, scaleY: target.scaleY };
      state = entity.fxKitRootMotion = {
        target, phase: 0, base,
        referenceHeight: Math.max(32, (Number(asset.rigProfile?.canvas?.height) || 160) * Math.abs(base.scaleY || 1))
      };
    }
    state.phase += (Math.max(0, deltaMs) / 1000) * Math.max(0, Number(move.speed) || 0);
    const offset = moveOffsets(move, state.phase, Math.max(0, Math.min(1.6, amplitude)));
    const worldX = Number.isFinite(entity.x) ? entity.x : target.x;
    const worldY = Number.isFinite(entity.y) ? entity.y : target.y;
    target.setPosition(worldX + offset.x * state.referenceHeight, worldY + offset.y * state.referenceHeight);
    target.setRotation(state.base.rotation + offset.r * Math.PI / 180);
    target.setScale(state.base.scaleX * offset.sx, state.base.scaleY * offset.sy);
  }

  playFxKitAttackPose(target, tuning, referenceHeight = 100, onComplete = null) {
    if (!target?.active || !Array.isArray(tuning?.keys) || tuning.keys.length < 2 || !tuning.durationMs) return null;
    const base = { x: target.x, y: target.y, rotation: target.rotation, scaleX: target.scaleX, scaleY: target.scaleY };
    const token = (target.__fxKitAttackPoseToken || 0) + 1;
    target.__fxKitAttackPoseToken = token;
    return this.tweens.addCounter({
      from: 0, to: 1, duration: tuning.durationMs, ease: "Linear",
      onUpdate: (tween) => {
        if (!target.active || target.__fxKitAttackPoseToken !== token) return;
        const pose = scalePose(sampleKeys(tuning.keys, tween.getValue()), tuning.power);
        target.setPosition(base.x + pose.x * referenceHeight, base.y + pose.y * referenceHeight);
        target.setRotation(base.rotation + pose.r * Math.PI / 180);
        target.setScale(base.scaleX * pose.sx, base.scaleY * pose.sy);
      },
      onComplete: () => {
        if (target.active && target.__fxKitAttackPoseToken === token) {
          target.setPosition(base.x, base.y).setRotation(base.rotation).setScale(base.scaleX, base.scaleY);
          if (typeof onComplete === "function") onComplete();
        }
      }
    });
  }

  playStudioStaticPlantAttack(plant, artwork, onImpact, onComplete = null, playAtlasAudio = true) {
    if (playAtlasAudio) this.playAtlasCharacterAudio(plant?.studioPlant, "attack", plant);
    if (!artwork?.active) {
      onImpact?.();
      onComplete?.();
      return false;
    }
    const authored = resolveFxKitAttackRuntime(plant?.studioPlant?.fxProfile?.profile);
    const fallback = plant?.studioPlant?.combat?.mode === "projectile" ? ATTACK.shoot : ATTACK.whip;
    const tuning = Array.isArray(authored.keys) && authored.keys.length > 1 && Number.isFinite(authored.durationMs)
      ? authored
      : { durationMs: fallback.dur, fireAt: fallback.fireAt, power: 1, keys: fallback.keys };
    const fireAt = Math.max(0.05, Math.min(0.95, Number(tuning.fireAt ?? fallback.fireAt)));
    let impactTriggered = false;
    const impactTimer = this.time.delayedCall(tuning.durationMs * fireAt, () => {
      if (impactTriggered) return;
      impactTriggered = true;
      onImpact?.();
    });
    const tween = this.playFxKitAttackPose(
      artwork,
      tuning,
      Math.max(32, Number(artwork.displayHeight) || Number(artwork.height) || 100),
      () => {
        impactTimer?.remove(false);
        if (!impactTriggered) {
          impactTriggered = true;
          onImpact?.();
        }
        onComplete?.();
      }
    );
    if (!tween) {
      impactTimer?.remove(false);
      if (!impactTriggered) onImpact?.();
      onComplete?.();
      return false;
    }
    return true;
  }

  applyFxKitPlantIdleMotion(plant, sprite, deltaMs = 0) {
    const move = plant?.studioPlant?.fxProfile?.profile?.move;
    if (!move || !sprite?.active) return;
    let state = plant.fxKitMotion;
    if (!state || state.sprite !== sprite) {
      state = plant.fxKitMotion = {
        sprite,
        phase: 0,
        base: { x: sprite.x, y: sprite.y, rotation: sprite.rotation, scaleX: sprite.scaleX, scaleY: sprite.scaleY },
        referenceHeight: Math.max(32, Number(sprite.displayHeight) || Number(sprite.height) || 100)
      };
    }
    state.phase += (Math.max(0, deltaMs) / 1000) * Math.max(0, Number(move.speed) || 0);
    const amplitude = Math.max(0, Math.min(1, Number(move.idleAmp ?? 0.25)));
    const offset = moveOffsets(move, state.phase, amplitude);
    const height = state.referenceHeight;
    sprite.setPosition(state.base.x + offset.x * height, state.base.y + offset.y * height);
    sprite.setRotation(state.base.rotation + offset.r * Math.PI / 180);
    sprite.setScale(state.base.scaleX * offset.sx, state.base.scaleY * offset.sy);
  }

  updatePlantIdleMotion(plant, deltaMs = 0) {
    if (!plant?.alive || !plant.view?.active) return;

    // Studio-authored plants keep their saved clip and return to idle after attacks.
    const studioPlant = plant.studioPlant;
    if (studioPlant) {
      if (plant.studioAttacking || plant.studioThrowing || plant.isAttacking) return;
      const skeletalRig = plant.view.getData?.("studioSkeletalRig");
      if (skeletalRig) {
        const idleClip = resolveSkeletalIdleClip(skeletalRig.profile);
        if (idleClip && skeletalRig._activeClipId !== idleClip.id) this.playStudioSkeletalRig(skeletalRig, idleClip.id);
        this.applyFxKitRootMotion(plant, studioPlant, deltaMs, Number(studioPlant.fxProfile?.profile?.move?.idleAmp ?? 0.25));
        return;
      }
      const artwork = plant.view.list?.find((child) =>
        child?.active && child.getData?.("studioPlantArtwork")
      );
      if (!artwork) return;
      const isSpriteSheet = artwork.getData?.("studioPlantSpriteSheet") === true;
      const stateIdle = isSpriteSheet
        ? this.playStudioAnimationState(plant.view, studioPlant, "plant", "idle")
        : false;
      const idleKey = "studio-" + studioPlant.id + "-idle";
      if (isSpriteSheet && (stateIdle || this.anims.exists(idleKey))) {
        if (!stateIdle && (!artwork.anims?.isPlaying || artwork.anims.currentAnim?.key !== idleKey)) {
          artwork.play(idleKey);
        }
      } else if (isSpriteSheet) {
        const idleFrame = getStudioAtlasFrameName(studioPlant, Number(studioPlant.animationProfile?.idle?.startFrame ?? 0));
        if (artwork.frame?.name !== idleFrame) {
          artwork.setFrame(idleFrame);
          this.applyStudioPlantAtlasFrameAnchor(artwork, studioPlant);
        }
      }
      // A single-image plant is still a valid animated actor: FX Studio idle
      // motion is applied to its artwork transform instead of a nonexistent frame.
      this.applyFxKitPlantIdleMotion(plant, artwork, deltaMs);
      return;
    }

    return;
  }

  updatePlants(delta) {
    const deltaMs = Number.isFinite(delta) ? Math.max(0, delta) : 0;
    for (const plant of this.plants) {
      if (!plant.alive) continue;
      this.updatePlantIdleMotion(plant, deltaMs);
      const studioProfile = plant.studioPlant?.combat || null;
      if (studioProfile?.mode === "blocker") continue;
      if (studioProfile?.mode === "energy") {
        plant.productionTimer = Math.max(0, (plant.productionTimer ?? studioProfile.energyIntervalMs) - deltaMs);
        if (plant.productionTimer <= 0) {
          plant.productionTimer += studioProfile.energyIntervalMs;
          this.spawnStudioEnergy(plant, studioProfile.energyAmount);
        }
        continue;
      }
      const config = studioProfile ? {
        cooldownMs: Number(studioProfile.cooldownMs) || 0,
        range: Number(studioProfile.range) || this.gridWidth,
        projectileDamage: Number(studioProfile.damage) || 0
      } : null;
      if (!config) continue;
      // Recover safely if a plant was created by an older or partial runtime
      // state that did not initialize its firing timer.
      const configuredCooldowns = normalizePlantAttackCooldowns({
        attackCount: studioProfile.attackCount,
        attackCooldownsMs: studioProfile.attackCooldownsMs,
        defaultCooldownMs: studioProfile.cooldownMs
      });
      const currentCooldowns = Array.isArray(plant.studioAttackCooldowns)
        ? plant.studioAttackCooldowns : configuredCooldowns.map(() => 0);
      plant.studioAttackCooldowns = advancePlantAttackCooldowns(
        configuredCooldowns.map((_, index) => currentCooldowns[index] ?? 0), deltaMs
      );
      // One actor plays one attack animation at a time, but each authored
      // attack slot keeps an independent ready-at timer.
      if (plant.studioAttacking || plant.studioThrowing) continue;
      const readyAttackIndex = findReadyPlantAttackIndex(plant.studioAttackCooldowns);
      if (readyAttackIndex < 0) continue;
      const cooldownMs = configuredCooldowns[readyAttackIndex];
      const plantLaneX = this.worldToLane(plant).localX;
      // Every shooter is lane-locked: it never targets an adjacent row.
      const plantColumn = Number.isInteger(plant.col)
        ? PhaserMath.Clamp(plant.col, 0, COLUMNS - 1)
        : PhaserMath.Clamp(Math.floor(((plantLaneX + this.gridWidth / 2) / this.gridWidth) * COLUMNS), 0, COLUMNS - 1);
      const plantRangeStage = resolvePlantProjectileRangeStage(studioProfile, COLUMNS);
      // Stage 1 is same-cell contact; stage 2 reaches across one empty cell.
      // Atlas range is authoritative for every attack type: stage 1 is the
      // same occupied cell, and stages 2–8 reach that many column steps.
      const maxColumnDelta = plantRangeStage === 1 ? 0 : plantRangeStage;
      const target = this.monsters
        .filter((monster) => {
          if (!monster?.alive || monster.charmed || monster.row !== plant.row ||
              monster.localX > this.gridWidth / 2) return false;
          const monsterCell = this.resolveCombatGridCell(monster.x, monster.y, monster.combatGridCell);
          monster.combatGridCell = monsterCell;
          const monsterColumn = monsterCell.col;
          const sameCell = monsterColumn === plantColumn;
          if (!sameCell && monster.localX < plantLaneX) return false;
          if (Math.abs(monsterColumn - plantColumn) > maxColumnDelta) return false;
          // Contact plants may only engage an enemy currently eating.
          return studioProfile?.mode !== "contact" || monster.isEating;
        })
        .sort((left, right) => Math.abs(left.localX - plantLaneX) - Math.abs(right.localX - plantLaneX))[0] || null;
      if (!target) continue;
      if (studioProfile?.mode === "melee" || studioProfile?.mode === "contact") {
        if (studioProfile.mode === "contact" && !target.isEating) continue;
        const attackArtwork = plant.view?.list?.find((child) => child?.getData?.("studioPlantArtwork"));
        const attackSprite = attackArtwork?.getData?.("studioPlantSpriteSheet") === true ? attackArtwork : null;
        const skeletalRig = plant.view?.getData?.("studioSkeletalRig");
        const hasStateAttack = attackSprite
          ? this.playStudioAnimationState(plant.view, plant.studioPlant, "plant", "attack", { restart: !plant.studioAttacking })
          : false;
        const animationKey = "studio-" + plant.studioPlant.id + "-attack";
        const applyStudioHit = () => {
          if (!plant.alive || !target.alive || (studioProfile.mode === "contact" && !target.isEating) || this.gameOver) return;
          if (skeletalRig && target.studioRig && !this.studioRigHitboxesOverlap(skeletalRig, plant.view, target.studioRig, target.view)) return;
          this.playEffects(this.effectIdsForPlantType(plant.type), "fire", this.effectPoint(plant.view));
          this.applyMonsterDamage(target, studioProfile.damage, plant.type);
          this.createProjectileImpact(target.view?.x ?? plant.x, target.view?.y ?? plant.y - 22, plant.type);
          this.damageMonsterIfNeeded(target);
        };
        if (skeletalRig?.profile.clips.some((clip) => clip.id === "attack")) {
          if (plant.studioAttacking) continue;
          plant.studioAttacking = true;
          const attackTuning = resolveFxKitAttackRuntime(plant.studioPlant.fxProfile?.profile);
          if (attackTuning.shake > 0) this.cameras.main.shake(140, attackTuning.shake);
          const rigHeight = Math.max(32, (Number(plant.studioPlant.rigProfile?.canvas?.height) || 160) * Math.abs(plant.view.scaleY || 1));
          this.playFxKitAttackPose(plant.view, attackTuning, rigHeight);
          this.playStudioSkeletalRig(skeletalRig, "attack", () => {
            const idle = resolveSkeletalIdleClip(skeletalRig.profile);
            if (idle) this.playStudioSkeletalRig(skeletalRig, idle.id);
            plant.studioAttacking = false;
            applyStudioHit();
          });
        } else if (attackSprite?.active && (hasStateAttack || this.anims.exists(animationKey))) {
          if (plant.studioAttacking) continue;
          plant.studioAttacking = true;
          if (!hasStateAttack) attackSprite.play(animationKey);
          attackSprite.once("animationcomplete", () => {
            if (attackSprite.active) { if (!this.playStudioAnimationState(plant.view, plant.studioPlant, "plant", "idle")) { const idleKey = "studio-" + plant.studioPlant.id + "-idle"; if (this.anims.exists(idleKey)) attackSprite.play(idleKey); else { attackSprite.setFrame(getStudioAtlasFrameName(plant.studioPlant, Number(plant.studioPlant.animationProfile?.idle?.startFrame ?? 0))); this.applyStudioPlantAtlasFrameAnchor(attackSprite, plant.studioPlant); } } }
            plant.studioAttacking = false;
            applyStudioHit();
          });
        } else if (attackArtwork?.active) {
          // Single-frame images have no frame animation to play. Give them a
          // visible, grounded plant-specific attack pose and align damage to impact.
          if (plant.studioAttacking) continue;
          plant.studioAttacking = true;
          this.playStudioStaticPlantAttack(plant, attackArtwork, applyStudioHit, () => {
            plant.studioAttacking = false;
          });
        } else {
          applyStudioHit();
        }
      } else {
        this.fireThorn(plant, target);
      }
      plant.studioAttackCooldowns[readyAttackIndex] = cooldownMs;
    }
  }

  spawnStudioEnergy(plant, amount) {
    const pickupId = "pickup-" + this.nextEnergyPickupId++;
    const token = this.add.container(plant.x, plant.y - 64).setDepth(35);
    token.setScale(0.02);
    this.tweens.add({
      targets: token, scale: 1.2, duration: 230, ease: "Back.easeOut",
      onComplete: () => {
        if (token.active) this.tweens.add({ targets: token, scale: 1, duration: 95, ease: "Sine.easeOut" });
      }
    });
    token.setSize(42, 42).setInteractive();
    if (token.input) token.input.cursor = "pointer";
    token.add([
      this.add.circle(0, 0, 17, 0x8fce70, 0.96).setStrokeStyle(3, 0xffefb0, 1),
      this.add.text(0, 0, "+" + amount, { fontFamily: "Arial", fontSize: "13px", color: "#fff8d7", fontStyle: "bold", stroke: "#38502b", strokeThickness: 3 }).setOrigin(0.5)
    ]);
    token.studioPickupId = pickupId;
    this.energyPickups.push(token);
    token.on("pointerdown", () => {
      if (!token.active || token.studioConsumed) return;
      token.studioConsumed = true;
      const collection = collectEnergy(this.energy, amount);
      this.energy = collection.energy;
      if (collection.collected > 0) {
        this.recordCombatEvent("energy_collected", { pickupId, amount: collection.collected });
        this.playEnergyCollectSound();
        this.setMessage("Collected " + collection.collected + " energy from " + (plant.studioPlant.name || plant.type) + ".");
      } else {
        this.recordCombatEvent("energy_discarded", { pickupId });
        this.setMessage("Energy is full. Spend energy before collecting more.");
      }
      this.energyPickups = this.energyPickups.filter((pickup) => pickup !== token);
      if (token.expiryTimer) token.expiryTimer.remove(false);
      token.destroy();
      this.refreshHud();
    });
    this.tweens.add({ targets: token, y: token.y - 9, duration: 700, ease: "Sine.easeInOut", yoyo: true, repeat: -1 });
    token.expiryTimer = this.time.delayedCall(ENERGY_PICKUP_TTL_MS, () => {
      if (token.active) {
        this.energyPickups = this.energyPickups.filter((pickup) => pickup !== token);
        this.recordCombatEvent("energy_discarded", { pickupId });
        token.destroy();
      }
    });
    this.recordCombatEvent("energy_spawned", { sourceCol: plant.col, sourceRow: plant.row, pickupId, amount });
  }


  fireThorn(plant, target) {
    if (plant.studioPlant) {
      if (plant.studioThrowing) return;
      this.playAtlasCharacterAudio(plant.studioPlant, "attack", plant);
      const hasStateAttack = this.playStudioAnimationState(plant.view, plant.studioPlant, "plant", "attack", { restart: !plant.studioThrowing });
      const animationKey = "studio-" + plant.studioPlant.id + "-attack";
      const sprite = plant.view?.list?.find((child) => child?.getData?.("studioPlantArtwork"));
      const spriteSheet = sprite?.getData?.("studioPlantSpriteSheet") === true;
      const pvzRig = plant.view?.getData?.("studioPvzRig");
      const pvzAnimations = plant.studioPlant.pvzRigProfile?.animations;
      if (pvzRig && pvzAnimations?.attack) {
        if (plant.studioThrowing) return;
        plant.studioThrowing = true;
        const electricFx = plant.view?.getData?.("studioPvzFx");
        electricFx?.setCharge(1);
        pvzRig.onComplete(() => {
          if (pvzAnimations.idle) pvzRig.setDefinition(pvzAnimations.idle);
          electricFx?.setCharge(0);
          plant.studioThrowing = false;
          if (plant.alive && target?.alive && !this.gameOver) {
            electricFx?.flash();
            this.fireThornProjectile(plant, target);
          }
        });
        pvzRig.setDefinition(pvzAnimations.attack);
      } else if (plant.studioThrowing) {
        return;
      } else if (plant.view?.getData?.("studioSkeletalRig")?.profile.clips.some((clip) => clip.id === "attack")) {
        const skeletalRig = plant.view.getData("studioSkeletalRig");
        if (plant.studioThrowing) return;
        plant.studioThrowing = true;
        this.playStudioSkeletalRig(skeletalRig, "attack", () => {
          const idle = resolveSkeletalIdleClip(skeletalRig.profile);
          if (idle) this.playStudioSkeletalRig(skeletalRig, idle.id);
          plant.studioThrowing = false;
          if (plant.alive && target?.alive && !this.gameOver) this.fireThornProjectile(plant, target);
        });
      } else if (sprite?.active && spriteSheet && (hasStateAttack || this.anims.exists(animationKey))) {
        if (plant.studioThrowing) return;
        plant.studioThrowing = true;
        const attackTuning = resolveFxKitAttackRuntime(plant.studioPlant.fxProfile?.profile);
        if (attackTuning.shake > 0) this.cameras.main.shake(140, attackTuning.shake);
        let projectileFired = false;
        const fireProjectile = () => {
          if (projectileFired) return;
          projectileFired = true;
          if (plant.alive && target?.alive && !this.gameOver) this.fireThornProjectile(plant, target);
        };
        const fireTimer = attackTuning.durationMs && Number.isFinite(attackTuning.fireAt)
          ? this.time.delayedCall(attackTuning.durationMs * attackTuning.fireAt, fireProjectile)
          : null;
        if (!hasStateAttack) sprite.play(animationKey);
        const baseAnimationDuration = Number(sprite.anims?.currentAnim?.duration) || 0;
        if (attackTuning.durationMs && baseAnimationDuration > 0) {
          sprite.anims.timeScale = Math.max(0.25, Math.min(3, baseAnimationDuration / attackTuning.durationMs));
        }
        if (Array.isArray(attackTuning.keys) && attackTuning.keys.length > 1 && attackTuning.durationMs) {
          const base = { x: sprite.x, y: sprite.y, rotation: sprite.rotation, scaleX: sprite.scaleX, scaleY: sprite.scaleY };
          const referenceHeight = Math.max(32, Number(sprite.displayHeight) || Number(sprite.height) || 100);
          this.tweens.addCounter({
            from: 0, to: 1, duration: attackTuning.durationMs, ease: "Linear",
            onUpdate: (tween) => {
              if (!sprite.active) return;
              const pose = scalePose(sampleKeys(attackTuning.keys, tween.getValue()), attackTuning.power);
              sprite.setPosition(base.x + pose.x * referenceHeight, base.y + pose.y * referenceHeight);
              sprite.setRotation(base.rotation + pose.r * Math.PI / 180);
              sprite.setScale(base.scaleX * pose.sx, base.scaleY * pose.sy);
            },
            onComplete: () => {
              if (!sprite.active) return;
              sprite.setPosition(base.x, base.y).setRotation(base.rotation).setScale(base.scaleX, base.scaleY);
            }
          });
        }
        sprite.once("animationcomplete", () => {
          if (sprite.anims) sprite.anims.timeScale = 1;
          if (sprite.active) { const idleKey = "studio-" + plant.studioPlant.id + "-idle"; if (this.anims.exists(idleKey)) sprite.play(idleKey); else { sprite.setFrame(getStudioAtlasFrameName(plant.studioPlant, Number(plant.studioPlant.animationProfile?.idle?.startFrame ?? 0))); this.applyStudioPlantAtlasFrameAnchor(sprite, plant.studioPlant); } }
          plant.studioThrowing = false;
          fireTimer?.remove(false);
          fireProjectile();
        });
      } else if (sprite?.active) {
        if (plant.studioThrowing) return;
        plant.studioThrowing = true;
        this.playStudioStaticPlantAttack(plant, sprite, () => {
          if (plant.alive && target?.alive && !this.gameOver) this.fireThornProjectile(plant, target);
        }, () => {
          plant.studioThrowing = false;
        }, false);
      } else this.fireThornProjectile(plant, target);
      return;
    }
  }


  fireThornProjectile(plant, target) {
    if (plant.studioPlant?.combat?.mode === "projectile") {
      const lane = this.worldToLane(plant);
      const localX = lane.localX;
      const row = plant.row;
      const profile = plant.studioPlant.combat;
      const laneOrigin = this.lanePoint(localX, row);
      const skeletalRig = plant.view?.getData?.("studioSkeletalRig");
      const muzzle = skeletalRig?.profile.attachments.some((item) => item.id === "muzzle")
        ? this.getStudioRigAttachmentWorld(skeletalRig, plant.view, "muzzle") : null;
      const pvzRig = plant.view?.getData?.("studioPvzRig");
      const pvzWeaponAnchor = plant.studioPlant.pvzRigProfile?.anchors?.weapon;
      let pvzMuzzle = null;
      if (pvzRig?.sprite?.active && pvzWeaponAnchor) {
        const pad = Number(plant.studioPlant.pvzRigProfile?.rig?.pad) || 8;
        const matrix = pvzRig.sprite.getWorldTransformMatrix();
        pvzMuzzle = matrix.transformPoint(
          pvzWeaponAnchor.x + pad - pvzRig.sprite.displayOriginX,
          pvzWeaponAnchor.y + pad - pvzRig.sprite.displayOriginY
        );
      }
      const attachment = plant.studioPlant.fxProfile?.profile?.projectileAttachment || (plant.studioPlant.projectile?.anchor ? plant.studioPlant.projectile : null);
      if (skeletalRig && !muzzle) {
        if (!attachment?.anchor) {
          console.error("Rigged projectile plant has no valid muzzle attachment (or saved FX launch anchor):", plant.studioPlant.id);
          return;
        }
      }
      const bodyBounds = plant.view?.getBounds?.();
      const authoredAnchor = attachment?.anchor && bodyBounds?.width > 0 && bodyBounds?.height > 0
        ? { x: bodyBounds.left + bodyBounds.width * attachment.anchor.x, y: bodyBounds.top + bodyBounds.height * attachment.anchor.y }
        : null;
      const launchPoint = authoredAnchor || (muzzle
        ? { x: muzzle.x, y: muzzle.y }
        : pvzMuzzle
          ? { x: pvzMuzzle.x, y: pvzMuzzle.y }
          : getProjectileLaunchPoint({ laneX: laneOrigin.x, laneY: laneOrigin.y, offsetX: profile.projectileLaunchOffsetX, offsetY: profile.projectileLaunchOffsetY }));
      const launchOffsetX = launchPoint.x - laneOrigin.x;
      const launchOffsetY = launchPoint.y - laneOrigin.y;
      const view = this.add.container(launchPoint.x, launchPoint.y).setDepth(16);
      const fxProfile = plant.studioPlant.fxProfile?.profile || {};
      const fxProjectile = attachment?.projectileProfile?.projectile || fxProfile.projectile || {};
      const fxAttack = resolveFxKitAttackRuntime(fxProfile);
      const fxPowerScale = Math.max(0.25, Math.min(2.5, fxAttack.power));
      const customFxTextureKey = ["studio-fx-projectile-published-" + plant.studioPlant.id, "studio-fx-projectile-testing-" + plant.studioPlant.id].find((key) => this.textures.exists(key));
      const useFrameAtlas = fxProjectile.source === "frame" && Boolean(fxProjectile.frame) &&
        this.textures.exists("fxkit-sample-atlas") && Boolean(this.textures.getFrame("fxkit-sample-atlas", fxProjectile.frame));
      const attachedTextureKey = plant.studioPlant.fxLoadoutProjectileTextureKey;
      const managedTextureKey = plant.studioPlant.projectileTextureKey;
      const textureKey = fxProjectile.source === "custom" && customFxTextureKey
        ? customFxTextureKey
        : managedTextureKey && this.textures.exists(managedTextureKey)
          ? managedTextureKey
          : attachedTextureKey && this.textures.exists(attachedTextureKey)
            ? attachedTextureKey
            : useFrameAtlas ? "fxkit-sample-atlas"
            : managedTextureKey || "studio-projectile-published-" + plant.studioPlant.id;
      if (fxProjectile.source !== "none" && this.textures.exists(textureKey)) {
        const projectile = plant.studioPlant.combat.projectile || {};
        const animationKey = textureKey === managedTextureKey ? "studio-projectile-" + plant.studioPlant.id : "studio-fx-loadout-projectile-" + plant.studioPlant.id;
        const hasFrames = !useFrameAtlas && fxProjectile.source !== "custom" && Number(projectile.frameCount) > 1 && this.anims.exists(animationKey);
        const selectedFrame = useFrameAtlas ? fxProjectile.frame : hasFrames ? "0" : undefined;
        const sprite = this.add.sprite(0, 0, textureKey, selectedFrame);
        sprite.setFlipX(attachment?.flipX === true);
        sprite.setVisible(!profile.projectileBaked);
        const frame = this.textures.getFrame(textureKey, hasFrames ? "0" : undefined);
        const width = Math.min(38, 28 * (frame.realWidth / frame.realHeight));
        const fxScale = Math.max(0.25, Math.min(2, Number(fxProjectile.scale ?? 1)));
        const attachmentScale = Math.max(0.25, Math.min(2.5, Number(attachment?.scale ?? 1)));
        const projectileScale = Math.max(0.25, Math.min(2.5, Number(profile.projectileSizePercent ?? 100) / 100 * fxScale * fxPowerScale * attachmentScale));
        sprite.setDisplaySize(width * projectileScale, 28 * projectileScale);
        if (hasFrames && !profile.projectileBaked) sprite.play(animationKey);
        view.add(sprite);
      } else if (fxProjectile.source !== "none" && !profile.projectileBaked) {
        const fxScale = Math.max(0.25, Math.min(2, Number(fxProjectile.scale ?? 1)));
        const projectileScale = Math.max(0.25, Math.min(2.5, Number(profile.projectileSizePercent ?? 100) / 100 * fxScale * fxPowerScale));
        view.add(this.add.circle(0, 0, 11 * projectileScale, 0xffc247, 1).setStrokeStyle(2 * projectileScale, 0xffefc2, 1));
      }
      const effectColor = /^#[0-9a-f]{6}$/i.test(profile.projectileEffectColor || "")
        ? Number.parseInt(profile.projectileEffectColor.slice(1), 16)
        : 0xffc247;
      view.setRotation((Number(profile.projectileRotation) || 0) * Math.PI / 180);
      this.playEffects(this.effectIdsForPlantType(plant.type), "fire", { x: launchPoint.x, y: launchPoint.y, view: plant.view });
      const projectileEffects = [...new Set([...(Array.isArray(attachment?.effects) ? attachment.effects : Array.isArray(attachment?.projectileProfile?.effects) ? attachment.projectileProfile.effects : []), ...(profile.statusEffectId ? [profile.statusEffectId] : [])])];
      this.effectDirector?.playAssigned(projectileEffects, "fire", { x: launchPoint.x, y: launchPoint.y, view: plant.view });
      this.projectiles.push({
        view, localX, row, target, startLocalX: localX, targetLocalX: Math.max(localX + 1, target.localX),
        launchOffsetX, launchOffsetY,
        speed: profile.projectileSpeed * Math.max(0.25, Math.min(2.5, Number(fxProjectile.speed ?? 0.55) / 0.55)) * fxPowerScale,
        projectileTrajectoryType: profile.projectileTrajectoryType || "arc",
        projectileCurveX: Number(profile.projectileCurveX) || 0,
        projectileCurveY: fxProjectile.arc != null
          ? Math.max(0, Math.min(1, Number(fxProjectile.arc))) * 220
          : fxAttack.arc != null && (!Number(profile.projectileCurveY) || Number(profile.projectileCurveY) === 110)
            ? fxAttack.arc * 220
            : (Number(profile.projectileCurveY) || 110),
        projectileTargetOffsetX: Number(profile.projectileTargetOffsetX) || 0, projectileTargetOffsetY: Number(profile.projectileTargetOffsetY) || 0,
        projectilePathPoints: Array.isArray(profile.projectilePathPoints) ? profile.projectilePathPoints : null,
        projectileRotationMode: profile.projectileRotationMode || "auto",
        projectileRotation: Number(profile.projectileRotation) || 0,
        projectileSpin: Number(fxProjectile.spin) || 0,
        projectileRotationOffset: Number(profile.projectileRotationOffset) || 0,
        projectileRotationSmoothing: Number(profile.projectileRotationSmoothing ?? 35),
        projectileRotationKeyframes: Array.isArray(profile.projectileRotationKeyframes) ? profile.projectileRotationKeyframes : null,
        damage: profile.damage, freeze: false, freezeDurationMs: 0,
        collisionRadius: profile.projectileCollisionRadius,
        dropSpeed: profile.projectileSpeed * Math.max(0.25, Math.min(2.5, Number(fxProjectile.speed ?? 0.55) / 0.55)) * fxPowerScale * 1.5,
        projectileHeight: profile.projectileHeight || 0, projectileEffectColor: effectColor,
        dropPhase: "horizontal", alive: true, trailTimer: 0,
        plantType: plant.type, studioPlantId: plant.studioPlant.id, projectileEffects, statusEffectSourcePoint: { x: launchPoint.x, y: launchPoint.y }
      });
      if (String(plant.type).includes("electric")) {
        this.applySquashStretch(plant.view, {
          preX: 0.9, preY: 1.13, impactX: 1.16, impactY: 0.84, durationMs: 170
        });
      }
      const hasAtlasAttackAudio = Array.isArray(plant.studioPlant?.atlasAudio) && plant.studioPlant.atlasAudio.some((entry) => entry?.state === "attack");
      if (!hasAtlasAttackAudio) this.playThornSound();
      return;
    }
  }

  // ---- مكتبة التأثيرات: تحديد التأثيرات المعيّنة وتشغيلها ----
  effectIdsForPlantType(type) {
    const studioPlant = this.studioPlantsByType?.[type] || null;
    return resolveAssignedEffectIds({ studioEntry: studioPlant });
  }

  effectIdsForMonster(monster) {
    return resolveAssignedEffectIds({ studioEntry: monster?.studioMonster || null });
  }

  resetMonsterStatusEffectsForTest(monster) {
    if (!monster) return;
    monster.alive = true;
    monster.hp = Math.max(1, Number(monster.maxHp) || Number(monster.hp) || 1);
    monster.activeStatusEffects = {};
    monster.pvzStatusFx?.clear?.();
    if (monster.hitFlashTimer) { monster.hitFlashTimer.remove(false); monster.hitFlashTimer = null; }
    if (monster.hitStopTimer) { monster.hitStopTimer.remove(false); monster.hitStopTimer = null; }
    for (const { target, wasPlaying } of monster.hitStopRestore || []) {
      if (!target?.active) continue;
      if (target === monster.monster01Sprite && Number.isFinite(monster.tierTint) && monster.tierTint !== 0xffffff) target.setTint?.(monster.tierTint);
      else target.clearTint?.();
      if (wasPlaying && target.anims?.isPaused) target.anims.resume();
    }
    monster.hitStopRestore = null;
    if (Number.isFinite(monster.hitStopCutoutRestore) && monster.studioCutoutRig) monster.studioCutoutRig.play(monster.hitStopCutoutRestore);
    monster.hitStopCutoutRestore = null;
    monster.hitAnimUntil = 0;
    monster.isEating = false;
    monster.isEatingIce = false;
    monster.iceTargetId = null;
    if (monster.freezeStage > 0) {
      monster.freezeStage = 0;
      this.restoreMonsterAfterFreeze(monster);
    } else {
      this.updateMonsterStatusEffects(monster, 0);
    }
    monster.freezeStage = 0;
    monster.freezeStageDecayMs = 0;
    monster.freezeRequiredHits = 5;
    monster.freezeRecoveryIntervalMs = 400;
    monster.freezeFullHoldMs = 0;
    monster.freezeRecoveryMs = 0;
    monster.freezeFrameIndex = 0;
    monster.freezeRemainingMs = 0;
    monster.singleImageStatus = "";
    monster.singleImageStatusUntil = 0;
    monster.monster01Sprite?.clearTint?.();
    if (monster.studioCutoutRig) this.playMonster01Animation(monster, "monster-01-walk", true);
  }

  applyMonsterStatusEffects(monster, effectIds = []) {
    if (!monster?.alive || !Array.isArray(effectIds)) return;
    const now = Number(this.time?.now) || 0;
    const active = monster.activeStatusEffects || (monster.activeStatusEffects = {});
    const appliedEffectIds = new Set();
    for (const effectId of effectIds) {
      const binding = resolveMonsterStatusEffect(monster.studioMonster?.monsterStatusEffects, effectId);
      if (!binding || appliedEffectIds.has(binding.id)) continue;
      appliedEffectIds.add(binding.id);
      if (binding.id === "freeze" && (monster.freezeStage || 0) >= binding.cumulativeHits) continue;
      if (binding.instantDamage > 0) {
        const statusDamage = binding.instantDamage *
          this.incomingMonsterDamageMultiplier(monster, binding.ignoreArmor === true);
        const instantDamage = this.isStudioPlaytest ? Math.min(statusDamage, Math.max(0, monster.hp - 1)) : statusDamage;
        monster.hp = applyHitPointsDamage(monster.hp, instantDamage).hp;
        if (instantDamage > 0 && monster.hp > 0) monster.unifiedIncomingHit = true;
        if (monster.hp <= 0) { this.damageMonsterIfNeeded(monster); return; }
      }
      if (binding.knockbackDistance > 0 && Number.isFinite(monster.localX)) {
        const nextLocalX = Math.max(-this.gridWidth / 2, Math.min(this.spawnLocalX,
          monster.localX + binding.knockbackDirection * binding.knockbackDistance));
        const point = this.monsterLanePoint(nextLocalX, monster.row);
        monster.localX = nextLocalX; monster.x = point.x; monster.y = point.y;
        monster.view?.setPosition?.(point.x, point.y + (monster.statusEffectModifiers?.verticalOffset || 0));
      }
      if (binding.id === "freeze") {
        this.freezeMonster(monster, {
          decayMs: binding.durationMs, fullHoldMs: binding.fullHoldMs,
          recoveryIntervalMs: binding.recoveryIntervalMs, requiredHits: binding.cumulativeHits
        });
        this.emitMonsterEvent(monster, "status-freeze", { effectId });
        continue;
      }
      const previous = active[binding.id];
      const previousExpiresAt = Number(previous?.expiresAt);
      const previousIsActive = Boolean(previous) && (!Number.isFinite(previousExpiresAt) || previousExpiresAt > now);
      const stackCount = Math.min(binding.maxStacks || 1, (previousIsActive ? Math.max(1, Number(previous.stackCount) || 1) : 0) + 1);
      active[binding.id] = {
        id: binding.id, sourceEffectId: effectId, stateId: binding.stateId,
        startedAt: now, expiresAt: binding.durationMs > 0 ? now + binding.durationMs : Infinity,
        stackCount, maxStacks: binding.maxStacks,
        damagePerSecond: binding.damagePerSecond * stackCount, movementMultiplier: binding.movementMultiplier,
        attackMultiplier: binding.attackMultiplier, scaleMultiplier: binding.scaleMultiplier,
        pullStrength: binding.pullStrength, verticalImpulse: binding.verticalImpulse,
        sinkDistance: binding.sinkDistance, stunned: binding.stunned, charmed: binding.charmed,
        ignoreArmor: binding.ignoreArmor, priority: binding.priority,
        damageRemainder: previousIsActive ? (previous.damageRemainder || 0) : 0
      };
      if (binding.stateId) this.emitMonsterEvent(monster, "status-" + binding.stateId, { effectId });
    }
    this.updateMonsterStatusEffects(monster, 0);
  }

  updateMonsterStatusEffects(monster, deltaMs = 0) {
    const now = Number(this.time?.now) || 0;
    const active = monster?.activeStatusEffects || {};
    let speedMultiplier = 1, attackMultiplier = 1, scaleMultiplier = 1, pullStrength = 0;
    let damage = 0, stunned = false, charmed = false, verticalOffset = 0;
    const visible = [];
    for (const [id, effect] of Object.entries(active)) {
      const expiresAt = Number(effect?.expiresAt);
      if (!effect || (Number.isFinite(expiresAt) && expiresAt <= now)) { delete active[id]; continue; }
      speedMultiplier *= Number.isFinite(effect.movementMultiplier) ? effect.movementMultiplier : 1;
      attackMultiplier *= Number.isFinite(effect.attackMultiplier) ? effect.attackMultiplier : 1;
      scaleMultiplier *= Number.isFinite(effect.scaleMultiplier) ? effect.scaleMultiplier : 1;
      pullStrength += Math.max(0, Number(effect.pullStrength) || 0);
      stunned = stunned || effect.stunned === true;
      charmed = charmed || effect.charmed === true;
      const startedAt = Number.isFinite(Number(effect.startedAt)) ? Number(effect.startedAt) : now;
      const duration = Math.max(1, expiresAt - startedAt);
      const progress = Number.isFinite(expiresAt) ? Math.max(0, Math.min(1, (now - startedAt) / duration)) : 0;
      if (effect.verticalImpulse > 0) verticalOffset -= Math.min(48, effect.verticalImpulse * 0.22) * Math.sin(Math.PI * progress);
      if (effect.sinkDistance > 0) verticalOffset += Math.min(35, effect.sinkDistance * 0.35) * progress;
      const accumulated = Math.max(0, Number(effect.damageRemainder) || 0) +
        Math.max(0, Number(effect.damagePerSecond) || 0) * Math.max(0, deltaMs) / 1000;
      const wholeDamage = Math.floor(accumulated);
      effect.damageRemainder = accumulated - wholeDamage;
      damage += wholeDamage * this.incomingMonsterDamageMultiplier(monster, effect.ignoreArmor === true);
      if (effect.stateId) visible.push(effect);
    }
    if (stunned) { speedMultiplier = 0; attackMultiplier = 0; }
    speedMultiplier = Math.max(0, Math.min(2, speedMultiplier));
    attackMultiplier = Math.max(0, Math.min(2, attackMultiplier));
    scaleMultiplier = Math.max(0.1, Math.min(2, scaleMultiplier));
    pullStrength = Math.max(0, Math.min(30, pullStrength));
    verticalOffset = Math.max(-80, Math.min(80, verticalOffset));
    visible.sort((a, b) => (Number(b.priority) || 0) - (Number(a.priority) || 0) ||
      (Number(b.expiresAt) || 0) - (Number(a.expiresAt) || 0));
    const selected = visible[0] || null;
    const previousState = monster.statusEffectVisualState || "";
    const nextState = selected?.stateId || "";
    if (nextState) {
      monster.singleImageStatus = nextState;
      monster.singleImageStatusUntil = selected.expiresAt;
      if (previousState !== nextState && monster.studioMonster?.singleImageProfile?.enabled) {
        this.playStudioAnimationState(monster.view, monster.studioMonster, "monster", nextState);
      }
      const presentationUntil = Number(monster.view?.getData?.("studioStatusUntil")) || 0;
      const presentationState = monster.view?.getData?.("studioStatusStateId") || "";
      const statusTextureKey = monster.studioMonster?.stateAnimationTextureKeys?.[nextState];
      const hasStatusSheet = Boolean(statusTextureKey && this.textures.exists(statusTextureKey));
      if (hasStatusSheet && monster.view?.active && presentationState !== nextState &&
        (previousState !== nextState || presentationUntil <= now)) {
        this.applyCharacterStateFromEffects([selected.sourceEffectId], "hit", this.effectPoint(monster.view));
      } else if (hasStatusSheet && monster.view?.active && presentationState === nextState &&
        selected.expiresAt > presentationUntil) {
        this.applyCharacterStateFromEffects([selected.sourceEffectId], "hit", this.effectPoint(monster.view));
      }
    } else if (previousState && !nextState) {
      if (monster.singleImageStatus === previousState) {
        monster.singleImageStatus = "";
        monster.singleImageStatusUntil = 0;
      }
      const view = monster.view;
      const timer = view?.getData?.("studioStatusRestoreTimer");
      if (timer?.remove) timer.remove(false);
      const overlay = view?.getData?.("studioStatusOverlay");
      if (overlay?.active) overlay.destroy();
      const baseSprite = view?.getData?.("studioStatusBaseSprite");
      const rigRoot = view?.getData?.("studioStatusRigRoot");
      if (baseSprite?.active) baseSprite.setVisible(true);
      if (rigRoot?.active) rigRoot.setVisible(true);
      if (view?.active) {
        view.setData("studioStatusBaseSprite", null);
        view.setData("studioStatusRigRoot", null);
        view.setData("studioStatusOverlay", null);
        view.setData("studioStatusStateId", null);
        view.setData("studioStatusPriority", null);
        view.setData("studioStatusUntil", null);
        view.setData("studioStatusRestoreTimer", null);
      }
    }
    monster.statusEffectVisualState = nextState;
    monster.charmed = charmed;
    const needsViewTransform = charmed || scaleMultiplier !== 1;
    if (needsViewTransform && monster.view?.active) {
      if (!Number.isFinite(monster.statusBaseScaleX)) {
        monster.statusBaseScaleX = Number(monster.view.scaleX) || 1;
        monster.statusBaseScaleY = Number(monster.view.scaleY) || 1;
      }
      monster.view.setScale(
        monster.statusBaseScaleX * scaleMultiplier * (charmed ? -1 : 1),
        monster.statusBaseScaleY * scaleMultiplier
      );
    } else if (!needsViewTransform && Number.isFinite(monster.statusBaseScaleX) && monster.view?.active) {
      monster.view.setScale(monster.statusBaseScaleX, monster.statusBaseScaleY || monster.statusBaseScaleX);
      monster.statusBaseScaleX = null; monster.statusBaseScaleY = null;
    }
    monster.statusEffectModifiers = { speedMultiplier, attackMultiplier, scaleMultiplier, pullStrength, verticalOffset, stunned, charmed };
    if (damage > 0 && monster.alive) {
      const appliedDamage = this.isStudioPlaytest ? Math.min(damage, Math.max(0, monster.hp - 1)) : damage;
      monster.hp = applyHitPointsDamage(monster.hp, appliedDamage).hp;
      if (monster.hp > 0 && appliedDamage > 0) monster.unifiedIncomingHit = true;
      if (monster.hp <= 0) this.damageMonsterIfNeeded(monster);
    }
    return monster.statusEffectModifiers;
  }

  effectPoint(view, yOffset = -34) {
    return view?.active ? { x: view.x, y: view.y + yOffset, view } : null;
  }

  applyCharacterStateFromEffects(effectIds, trigger, point) {
    if (trigger !== "hit" && trigger !== "damaged") return;
    const view = point?.view;
    if (!view?.active) return;
    const plantId = view.getData?.("studioPlantId");
    const monsterId = view.getData?.("studioMonsterId");
    const asset = plantId ? this.studioPlantsByType?.[plantId] : monsterId ? this.studioMonstersById?.[monsterId] : null;
    const animationStates = Object.fromEntries([
      ...Object.entries(asset?.stateAnimations || {}),
      ...(Array.isArray(asset?.animationStates) ? asset.animationStates.filter((item) => item?.id).map((item) => [item.id, item]) : [])
    ]);
    if (!Object.keys(animationStates).length || !asset.stateAnimationTextureKeys) return;
    const matchedState = (effectIds || []).map((effectId) => ({
      effectId,
      isStatusEffect: Boolean(monsterId && resolveMonsterStatusEffectId(effectId)),
      binding: monsterId ? resolveMonsterStatusEffect(asset?.monsterStatusEffects, effectId) : null
    })).filter(({ effectId, binding, isStatusEffect }) => {
      const candidate = isStatusEffect ? binding?.stateId : effectId;
      return candidate && animationStates[candidate] && asset.stateAnimationTextureKeys[candidate] &&
        this.textures.exists(asset.stateAnimationTextureKeys[candidate]);
    }).sort((a, b) => (Number(b.binding?.priority) || 0) - (Number(a.binding?.priority) || 0))[0];
    const stateId = matchedState?.binding?.stateId || matchedState?.effectId;
    if (!stateId) return;
    const kind = plantId ? "plant" : "monster";
    const textureKey = asset.stateAnimationTextureKeys[stateId];
    const animationKey = "studio-" + kind + "-" + asset.id + "-state-" + stateId;
    const rigRoot = view.getData("studioSkeletalRig")?.root || null;
    const baseSprite = view.getData("studioStatusBaseSprite") ||
      (view.list || []).find((child) => child?.active && child.texture?.key === asset.textureKey) || null;
    if (!baseSprite?.active && !rigRoot?.active) return;
    const incomingPriority = Number(matchedState?.binding?.priority) || 0;
    const activePriority = Number(view.getData("studioStatusPriority")) || 0;
    const activeUntil = Number(view.getData("studioStatusUntil")) || 0;
    if (activeUntil > (Number(this.time?.now) || 0) && activePriority > incomingPriority) return;
    const oldTimer = view.getData("studioStatusRestoreTimer");
    if (oldTimer?.remove) oldTimer.remove(false);
    const oldOverlay = view.getData("studioStatusOverlay");
    if (oldOverlay?.active) oldOverlay.destroy();
    if (baseSprite?.active) baseSprite.setVisible(false);
    if (rigRoot?.active) rigRoot.setVisible(false);
    const bounds = view.getData("studioCharacterBounds") || {};
    const overlay = this.add.sprite(
      baseSprite?.x ?? bounds.x ?? 0,
      baseSprite?.y ?? bounds.y ?? 0,
      textureKey,
      0
    )
      .setOrigin(baseSprite?.originX ?? 0.5, baseSprite?.originY ?? 1)
      .setScale(baseSprite?.scaleX ?? 1, baseSprite?.scaleY ?? 1)
      .setFlipX(Boolean(baseSprite?.flipX))
      .setAlpha(baseSprite?.alpha ?? 1);
    if (!baseSprite && bounds.width && bounds.height) overlay.setDisplaySize(bounds.width, bounds.height);
    view.add(overlay);
    if (this.anims.exists(animationKey)) overlay.play(animationKey);
    view.setData("studioStatusBaseSprite", baseSprite);
    view.setData("studioStatusRigRoot", rigRoot);
    view.setData("studioStatusOverlay", overlay);
    view.setData("studioStatusStateId", stateId);
    view.setData("studioStatusPriority", incomingPriority);
    const definition = getEffect(matchedState?.effectId || stateId);
    const permanentStatus = matchedState?.binding?.durationMs === 0;
    const configuredDuration = Number(matchedState?.binding?.durationMs) || 0;
    const duration = permanentStatus ? 0 : Math.max(350, configuredDuration, ...(definition?.layers || []).map((layer) => (Number(layer.delay) || 0) + (Number(layer.life || layer.ms) || 0)));
    view.setData("studioStatusUntil", permanentStatus ? Infinity : (Number(this.time?.now) || 0) + duration);
    const timer = permanentStatus ? null : this.time.delayedCall(duration, () => {
      if (baseSprite?.active) baseSprite.setVisible(true);
      if (rigRoot?.active) rigRoot.setVisible(true);
      if (overlay.active) overlay.destroy();
      if (view.active) {
        view.setData("studioStatusBaseSprite", null);
        view.setData("studioStatusRigRoot", null);
        view.setData("studioStatusOverlay", null);
        view.setData("studioStatusStateId", null);
        view.setData("studioStatusPriority", null);
        view.setData("studioStatusUntil", null);
        view.setData("studioStatusRestoreTimer", null);
      }
    });
    view.setData("studioStatusRestoreTimer", timer);
  }

  effectAnchorsForTarget(point) {
    const view = point?.view;
    if (!view?.active) return {};
    const plantId = view.getData?.("studioPlantId");
    const monsterId = view.getData?.("studioMonsterId");
    const asset = monsterId ? this.studioMonstersById?.[monsterId] : plantId ? this.studioPlantsByType?.[plantId] : null;
    return asset?.effectAnchors || {};
  }

  fxKitAssetForTarget(point, plantType = "") {
    const view = point?.view;
    const plantId = view?.getData?.("studioPlantId");
    const monsterId = view?.getData?.("studioMonsterId");
    if (monsterId) return this.studioMonstersById?.[monsterId] || null;
    if (plantId) return this.studioPlantsByType?.[canonicalPlantId(plantId)] || null;
    if (plantType) return this.studioPlantsByType?.[canonicalPlantId(plantType)] || null;
    return null;
  }

  playFxKitProfileEffect(asset, channel, point = {}) {
    const profile = asset?.fxProfile?.profile;
    if (!profile || !this.effectDirector) return false;
    const view = point.view;
    const sprite = view?.list?.find((child) =>
      child?.active && (child.getData?.("studioPlantSprite") || child.getData?.("studioMonsterSprite"))
    ) || view?.list?.find((child) => child?.active && child.anims);
    const frameWidth = Math.max(1, Number(sprite?.frame?.realWidth || sprite?.width) || Number(asset.rigProfile?.canvas?.width) || 160);
    const frameHeight = Math.max(1, Number(sprite?.frame?.realHeight || sprite?.height) || Number(asset.rigProfile?.canvas?.height) || 160);
    const scaleX = Math.abs((Number(sprite?.scaleX) || 1) * (Number(view?.scaleX) || 1));
    const scaleY = Math.abs((Number(sprite?.scaleY) || 1) * (Number(view?.scaleY) || 0.5));
    const originX = Number.isFinite(sprite?.originX) ? sprite.originX : 0.5;
    const originY = Number.isFinite(sprite?.originY) ? sprite.originY : 1;
    let x = point.x, y = point.y;
    if (view?.active && channel === "fire" && Number.isFinite(profile.muzzle?.x) && Number.isFinite(profile.muzzle?.y)) {
      x = view.x + (profile.muzzle.x - originX * frameWidth) * scaleX;
      y = view.y + (profile.muzzle.y - originY * frameHeight) * scaleY;
    } else if (view?.active && channel === "dust") {
      const dust = profile.dust || {};
      const anchorX = Number.isFinite(dust.ax) ? dust.ax : originX;
      const anchorY = Number.isFinite(dust.ay) ? dust.ay : originY;
      x = view.x + (anchorX - originX) * frameWidth * scaleX;
      y = view.y + (anchorY - originY) * frameHeight * scaleY;
    }
    const height = Math.max(32, frameHeight * scaleY);
    if (channel === "hit" && Number(profile.hit?.shake) > 0) {
      this.cameras.main.shake(140, Math.max(0, Math.min(0.03, Number(profile.hit.shake))));
    }
    if (channel === "hit" && sprite?.active && Number(profile.hit?.knockback) > 0) {
      const base = { x: sprite.x, y: sprite.y, rotation: sprite.rotation, scaleX: sprite.scaleX, scaleY: sprite.scaleY };
      const referenceHeight = Math.max(32, Number(sprite.displayHeight) || Number(sprite.height) || 100);
      this.tweens.addCounter({
        from: 0, to: 1, duration: 260, ease: "Linear",
        onUpdate: (tween) => {
          if (!sprite.active) return;
          const pose = scalePose(sampleKeys(HIT_KEYS, tween.getValue()), Math.max(0, Math.min(3, Number(profile.hit.knockback))));
          sprite.setPosition(base.x + pose.x * referenceHeight, base.y + pose.y * referenceHeight);
          sprite.setRotation(base.rotation + pose.r * Math.PI / 180);
          sprite.setScale(base.scaleX * pose.sx, base.scaleY * pose.sy);
        },
        onComplete: () => {
          if (sprite.active) sprite.setPosition(base.x, base.y).setRotation(base.rotation).setScale(base.scaleX, base.scaleY);
        }
      });
    }
    return playFxKitProfileEffect(this.effectDirector, profile, channel, {
      ...point, x, y,
      depth: Number.isFinite(point.depth) ? point.depth : (Number(view?.depth) || 0) + 1,
      facing: point.facing === -1 ? -1 : 1,
      height, assetId: asset.id
    });
  }

  attachPVZStatusEffects(monster, sprite) {
    if (!sprite?.active || !sprite.texture || !sprite.frame) return null;
    const bounds = sprite.getBounds?.();
    if (!bounds || !(bounds.width > 0) || !(bounds.height > 0)) return null;
    const proxy = this.add.image(bounds.centerX, bounds.centerY, sprite.texture.key, sprite.frame.name)
      .setOrigin(0.5, 0.5)
      .setDisplaySize(bounds.width, bounds.height)
      .setFlipX(Boolean(sprite.flipX))
      .setDepth((Number(monster.view?.depth) || 8) + 2)
      .setVisible(false);
    const syncProxy = () => {
      if (!sprite.active || !proxy.active) return;
      const nextBounds = sprite.getBounds?.();
      if (!nextBounds || !(nextBounds.width > 0) || !(nextBounds.height > 0)) return;
      proxy.setPosition(nextBounds.centerX, nextBounds.centerY)
        .setDisplaySize(nextBounds.width, nextBounds.height)
        .setFlipX(Boolean(sprite.flipX))
        .setDepth((Number(monster.view?.depth) || 8) + 2);
    };
    this.events.on("update", syncProxy);
    const targetTint = sprite.getData?.("studioMonsterSprite") ? (monster.studioMonster?.singleImageProfile?.enabled ? 0xffffff : (monster.tierTint ?? 0xffffff)) : (sprite.tintTopLeft ?? 0xffffff);
    let fx;
    try {
      fx = PVZStatusEffects.attach(this, proxy, { targetSprite: sprite, targetTint });
    } catch (error) {
      this.events.off("update", syncProxy);
      proxy.destroy();
      throw error;
    }
    fx.targetSprite = sprite;
    const dispose = fx.destroy.bind(fx);
    let disposed = false;
    const onSpriteDestroy = () => fx.destroy();
    sprite.once("destroy", onSpriteDestroy);
    fx.destroy = () => {
      if (disposed) return;
      disposed = true;
      sprite.off("destroy", onSpriteDestroy);
      this.events.off("update", syncProxy);
      if (proxy.active) {
        proxy.removeAllListeners?.("destroy");
        proxy.destroy();
      }
      dispose();
    };
    syncProxy();
    return fx;
  }

  playMonsterStatusEffectVisuals(monster, effectIds, point, sourcePoint = null) {
    if (!point || !Array.isArray(effectIds)) return;
    let sprite = monster?.monster01Sprite?.active
      ? monster.monster01Sprite
      : monster?.view?.list?.find((child) => child?.active && child.getData?.("studioMonsterSprite"));
    if (!sprite?.active && monster?.studioRig?.root) {
      const candidates = [];
      const collectRigSprites = (node) => {
        for (const child of node?.list || []) {
          if (child?.active && child.texture?.getSourceImage && child.frame?.cutWidth > 0) {
            const bounds = child.getBounds?.();
            if (bounds?.width > 1 && bounds?.height > 1) candidates.push({ child, area: bounds.width * bounds.height });
          }
          if (Array.isArray(child?.list)) collectRigSprites(child);
        }
      };
      collectRigSprites(monster.studioRig.root);
      sprite = candidates.sort((a, b) => b.area - a.area)[0]?.child || null;
    }
    for (const effectId of effectIds) {
      const binding = resolveMonsterStatusEffect(monster?.studioMonster?.monsterStatusEffects, effectId);
      if (!binding) continue;
      if (sprite?.active) {
        try {
          if (!monster.pvzStatusFx || monster.pvzStatusFx.targetSprite !== sprite) {
            monster.pvzStatusFx?.destroy?.();
            monster.pvzStatusFx = this.attachPVZStatusEffects(monster, sprite);
          }
          monster.pvzStatusFx.add(binding.id, {
            statusDurationMs: binding.durationMs,
            visual: binding.visual,
            src: sourcePoint || { x: point.x - 350, y: point.y }
          });
          continue;
        } catch (error) {
          console.warn("Uploaded PVZ effect failed; using shared VFX fallback:", binding.id, error);
        }
      }
      const effect = getEffect(binding.visualEffectId) || getEffect(binding.stateId) || getEffect(binding.id);
      if (!effect || !this.effectDirector) continue;
      const visual = binding.visual || {};
      this.effectDirector.play(effect, {
        ...point,
        x: point.x + (Number(visual.offsetX) || 0),
        y: point.y + (Number(visual.offsetY) || 0),
        intensity: visual.intensity,
        scale: visual.scale,
        speed: visual.speed,
        durationMs: visual.durationMs || binding.durationMs,
        alpha: visual.alpha,
        rotation: visual.rotation
      });
    }
  }

  playEffects(effectIds, trigger, point, extra = {}) {
    if (!this.effectDirector || !point) return;
    const fxAsset = this.fxKitAssetForTarget(point);
    if (trigger === "fire") this.playFxKitProfileEffect(fxAsset, "fire", { ...point, ...extra });
    if (trigger === "damaged" || trigger === "hit") this.playFxKitProfileEffect(fxAsset, "hit", { ...point, ...extra });
    if (trigger === "death") this.playFxKitProfileEffect(fxAsset, "death", { ...point, ...extra });
    if (!effectIds?.length) return;
    this.applyCharacterStateFromEffects(effectIds, trigger, point);
    const depth = Number.isFinite(point.depth) ? point.depth : (Number(point.view?.depth) || 0) + 1;
    this.effectDirector.playAssigned(effectIds, trigger, { ...point, ...extra, depth, effectAnchors: this.effectAnchorsForTarget(point) });
  }

  startEntityEffects(entity, effectIds, view, facing = 1) {
    if (!this.effectDirector) return;
    const asset = this.fxKitAssetForTarget({ view });
    const smoke = asset?.fxProfile?.profile?.smoke;
    if (smoke?.enabled && Array.isArray(smoke.emitters) && smoke.emitters.length) {
      const interval = Math.max(80, 1000 / Math.max(1, Math.min(24, Number(smoke.rate) || 1)));
      const idleFactor = Math.max(0.05, Math.min(1, Number(smoke.idleFactor ?? 0.35)));
      const event = this.time.addEvent({
        delay: interval,
        loop: true,
        callback: () => {
          if (!entity?.alive || !view?.active) { event.remove(); return; }
          const isIdle = asset?.type === "plant" || entity.isEating || entity.isEatingIce;
          if (isIdle && Math.random() > idleFactor) return;
          const sprite = view.list?.find((child) =>
            child?.active && (child.getData?.("studioPlantSprite") || child.getData?.("studioMonsterSprite"))
          ) || view.list?.find((child) => child?.active && child.anims);
          const frameWidth = Math.max(1, Number(sprite?.frame?.realWidth || sprite?.width) || Number(asset.rigProfile?.canvas?.width) || 160);
          const frameHeight = Math.max(1, Number(sprite?.frame?.realHeight || sprite?.height) || Number(asset.rigProfile?.canvas?.height) || 160);
          const scaleX = Math.abs((Number(sprite?.scaleX) || 1) * (Number(view.scaleX) || 0.5));
          const scaleY = Math.abs((Number(sprite?.scaleY) || 1) * (Number(view.scaleY) || 0.5));
          const originX = Number.isFinite(sprite?.originX) ? sprite.originX : 0.5;
          const originY = Number.isFinite(sprite?.originY) ? sprite.originY : 1;
          const height = Math.max(32, frameHeight * scaleY);
          for (const emitter of smoke.emitters.slice(0, 6)) {
            const localX = (Number(emitter.x ?? 0.5) - originX) * frameWidth * scaleX;
            const localY = (Number(emitter.y ?? 0.8) - originY) * frameHeight * scaleY;
            const angle = Number(view.rotation) || 0;
            const x = view.x + localX * Math.cos(angle) - localY * Math.sin(angle);
            const y = view.y + localX * Math.sin(angle) + localY * Math.cos(angle);
            this.playFxKitProfileEffect(asset, "smoke", { x, y, view, facing, depth: (Number(view.depth) || 0) + 1, height });
          }
        }
      });
      view.once?.("destroy", () => event.remove());
    }
    if (!effectIds?.length) return;
    this.playEffects(effectIds, "spawn", this.effectPoint(view), { facing });
    this.effectDirector.startAuras(effectIds, () =>
      (entity.alive && view?.active ? { x: view.x, y: view.y - 34, view, facing, depth: (Number(view.depth) || 0) + 1, effectAnchors: this.effectAnchorsForTarget({ view }) } : null));
  }

  createFreezeImpact(x, y, plantType = "") {
    const effectId = getPlantVFXProfile(plantType)?.impact;
    if (effectId && this.vfxManager?.play(effectId, x, y, { tint: 0xbcecff, count: 9, durationMs: 320, endScale: 1.8 })) return;
    const burst = this.add.container(x, y).setDepth(25);
    const core = this.add.circle(0, 0, 11, 0xe9fbff, 0.95);
    const ring = this.add.circle(0, 0, 22, 0x72d9ff, 0.72).setStrokeStyle(3, 0xe6fbff, 0.95);
    const shards = [];
    for (let index = 0; index < 6; index += 1) {
      const angle = index * Math.PI / 3;
      shards.push(this.add.triangle(Math.cos(angle) * 22, Math.sin(angle) * 22, 0, -6, 5, 5, -5, 5, 0xc9f2ff, 0.95).setRotation(angle));
    }
    burst.add([ring, core, ...shards]);
    this.tweens.add({ targets: burst, scale: 1.8, alpha: 0, duration: 320, ease: "Cubic.easeOut", onComplete: () => burst.destroy() });
  }

  createProjectileImpact(x, y, plantType = "", customTint = null) {
    const fxAsset = this.fxKitAssetForTarget(null, plantType);
    if (this.playFxKitProfileEffect(fxAsset, "impact", { x, y, depth: 25 })) return;
    const effectId = getPlantVFXProfile(plantType)?.impact;
    const tint = Number.isInteger(customTint) ? customTint : null;
    if (effectId && this.vfxManager?.play(effectId, x, y, { ...(tint === null ? {} : { tint }), count: 8, durationMs: 220, endScale: 2.1 })) return;
  }

  createProjectileTrail(x, y, plantType = "", customTint = null) {
    const fxAsset = this.fxKitAssetForTarget(null, plantType);
    if (this.playFxKitProfileEffect(fxAsset, "trail", { x, y, depth: 14 })) return;
    const effectId = getPlantVFXProfile(plantType)?.trail;
    const tint = Number.isInteger(customTint) ? customTint : null;
    if (effectId && this.vfxManager?.playProjectileTrail(effectId, x, y, { ...(tint === null ? {} : { tint }), count: 3, durationMs: 180, endScale: 1.6 })) return;
    const fallbackTint = tint ?? getProjectileVFXProfile(plantType)?.tint ?? 0xffc247;
    const spark = this.add.circle(x, y, PhaserMath.Between(2, 4), fallbackTint, 0.72).setDepth(14);
    this.tweens.add({
      targets: spark,
      x: x - PhaserMath.Between(5, 12),
      y: y + PhaserMath.Between(-5, 5),
      alpha: 0,
      scale: 0.15,
      duration: 210,
      ease: "Sine.easeOut",
      onComplete: () => spark.destroy()
    });
  }


  createFootstepDust(x, y, scale = 1, fxAsset = null, view = null) {
    if (this.playFxKitProfileEffect(fxAsset, "dust", { x, y, view, depth: 12, height: Math.max(32, 160 * scale) })) return;
    const puff = this.add.container(x, y).setDepth(12);
    const size = PhaserMath.Between(4, 7) * scale;
    const cloud = this.add.ellipse(0, 0, size * 2.2, size, 0xb99a70, 0.34);
    const grit = this.add.circle(PhaserMath.Between(-5, 5) * scale, -2 * scale, Math.max(1, size * 0.32), 0xe0c89c, 0.55);
    puff.add([cloud, grit]);
    this.tweens.add({
      targets: puff, x: x - PhaserMath.Between(8, 17) * scale,
      y: y - PhaserMath.Between(5, 11) * scale, alpha: 0, scale: 1.7,
      duration: 360, ease: "Sine.easeOut", onComplete: () => puff.destroy()
    });
  }

  createStoneHitDust(x, y, scale = 1) {
    const burst = this.add.container(x, y).setDepth(25);
    const colors = [0xd9c49b, 0x9e8763, 0xe7d8b8, 0x76563a];
    const bits = [];
    for (let i = 0; i < 7; i += 1) {
      const bit = this.add.circle(0, 0, PhaserMath.Between(2, 4) * scale,
        colors[i % colors.length], 0.9);
      bits.push(bit);
    }
    burst.add(bits);
    bits.forEach((bit, index) => {
      const angle = (Math.PI * 2 * index) / bits.length;
      this.tweens.add({
        targets: bit,
        x: Math.cos(angle) * PhaserMath.Between(10, 20) * scale,
        y: Math.sin(angle) * PhaserMath.Between(8, 17) * scale,
        alpha: 0, scale: 0.2, duration: 260, ease: "Cubic.easeOut"
      });
    });
    this.time.delayedCall(280, () => burst.destroy());
  }

  createMonsterDefeatBurst(x, y, scale = 1) {
    const burst = this.add.container(x, y).setDepth(26);
    const puff = this.add.ellipse(0, 8, 42 * scale, 18 * scale, 0xc4a77a, 0.48);
    const bones = [];
    for (let i = 0; i < 4; i += 1) {
      const bone = this.add.rectangle(0, 0, 12 * scale, 3 * scale, 0xe7d9b8, 0.95);
      bones.push(bone);
    }
    burst.add([puff, ...bones]);
    bones.forEach((bone, index) => {
      const angle = (Math.PI * 2 * index) / bones.length;
      this.tweens.add({
        targets: bone,
        x: Math.cos(angle) * 23 * scale,
        y: Math.sin(angle) * 18 * scale - 7 * scale,
        angle: PhaserMath.Between(-100, 100),
        alpha: 0, duration: 340, ease: "Cubic.easeOut"
      });
    });
    this.tweens.add({
      targets: puff, scale: 1.8, alpha: 0, duration: 330,
      onComplete: () => burst.destroy()
    });
  }

  getStageWaveEntries(wave) {
    return this.stageMonsterEntries.filter(entry => Number(entry.wave || 1) === wave);
  }

  getStageWaveSize(wave) {
    return this.getStageWaveEntries(wave).reduce((sum, entry) => sum + Math.max(1, Number(entry.count) || 1), 0);
  }

  getStageMonsterEntry(spawnIndex = 0) {
    let offset = Math.max(0, spawnIndex);
    const entries = this.getStageWaveEntries(this.wave);
    const weighted = entries.map((entry) => this.studioMonstersById?.[entry.id]).filter((monster) =>
      monster?.monsterProfile?.spawnWeight > 0 &&
      Number(monster.monsterProfile.firstWave || 1) <= this.wave
    );
    if (weighted.length) {
      const selected = selectWeightedStudioMonster(weighted, this.wave, (min, max) =>
        this.simulationRandom.nextInt(min, max)
      );
      if (selected) return entries.find((entry) => entry.id === selected.id) || null;
    }
    for (const entry of entries) {
      const count = Math.max(1, Number(entry.count) || 1);
      if (offset < count) return entry;
      offset -= count;
    }
    return null;
  }

  playMonster01Animation(monster, key, force = false) {
    if (this.isStudioCutoutReview && monster?.studioCutoutReviewAnimationId && monster.studioCutoutRig) return true;
    if(monster?.studioMonster?.singleImageProfile?.enabled)return false;
    if (monster?.studioMonster?.cutoutRigProfile && monster.studioCutoutRig) {
      const rig = monster.studioCutoutRig;
      const requested = key === "monster-01-death" ? "death"
        : key === "monster-01-hit" ? "hit"
        : key === "monster-01-bite" ? "attack"
        : key === "monster-01-spawn" ? "spawn"
        : key === "monster-01-run" ? "run"
        : key === "monster-01-walk" ? "walk" : "idle";
      if (rig.state === "death" && requested !== "death") return true;
      if (rig.state === "hit" && monster.hitAnimUntil > this.time.now && !["hit", "death"].includes(requested)) {
        rig.play(1);
        return true;
      }
      if (rig.state === "attack" && monster.isEating && !["attack", "hit", "death"].includes(requested)) {
        rig.play(1);
        return true;
      }
      const definitions = monster.studioCutoutAnimations || { walk: rig.rig.def };
      const stateId = resolveCutoutAnimationState(requested, Object.keys(definitions));
      if (!stateId) { rig.play(0); return true; }
      const definition = definitions[stateId];
      if (rig.state !== stateId || (force && ["hit", "death", "spawn"].includes(stateId))) rig.setDefinition(definition);
      const moving = ["walk", "run"].includes(requested) && ["walk", "run"].includes(stateId);
      if (moving) {
        const stride = Math.max(0.1, Number(definition.stride) || 34);
        const frequency = Math.max(0.01, Number(definition.freq) || 1.5);
        const scale = Math.max(0.01, Math.abs(Number(rig.sprite.scaleX) || 1));
        const authoredSpeed = stride * frequency * scale;
        const effectSpeed = Number.isFinite(monster.statusEffectModifiers?.speedMultiplier) ? monster.statusEffectModifiers.speedMultiplier : 1;
        rig.play(Math.max(0, Math.min(2.5, ((Number(monster.speed) || 0) * effectSpeed) / authoredSpeed)));
      } else if (stateId === "attack") {
        const effectAttack = Number.isFinite(monster.statusEffectModifiers?.attackMultiplier) ? monster.statusEffectModifiers.attackMultiplier : 1;
        rig.play(Math.max(0, Math.min(2.5, effectAttack)));
      } else if (definition.loop === false || stateId === "idle" || stateId === "hit" || stateId === "death" || stateId === "spawn") {
        rig.play(1);
      } else {
        rig.play(0);
      }
      return true;
    }
    if (monster?.studioMonster?.rigProfile && monster.studioRig) {
      const action = key === "monster-01-death" ? "death"
        : key === "monster-01-hit" ? "hit"
        : key === "monster-01-bite" ? "attack"
        : ["monster-01-walk", "monster-01-run"].includes(key) ? "move" : "idle";
      if (action === "attack" && !force && monster.hitAnimUntil > this.time.now) return;
      const rig = monster.studioRig;
      const activeId = rig._activeClipId;
      const protectedAction = (activeId === "death" && action !== "death")
        || (activeId === "frozen" && !["frozen", "death"].includes(action))
        || ((monster.freezeStage || 0) > 0 && !["frozen", "death"].includes(action))
        || (["attack", "hit"].includes(activeId) && ["idle", "move"].includes(action));
      if (protectedAction && (activeId === "death" || activeId === "frozen" || (monster.freezeStage || 0) > 0 || !force)) return;
      const clip = rig.profile.clips.find((entry) => entry.id === action)
        || (action === "hit" ? rig.profile.clips.find((entry) => entry.id === "attack") : null)
        || resolveSkeletalIdleClip(rig.profile);
      if (clip && !force && activeId === clip.id) return;
      if (clip) {
        const returnsToIdle = ["attack", "hit"].includes(action);
        if (action === "attack") {
          const attackTuning = resolveFxKitAttackRuntime(monster.studioMonster.fxProfile?.profile);
          if (attackTuning.shake > 0) this.cameras.main.shake(140, attackTuning.shake);
          const rigHeight = Math.max(32, (Number(monster.studioMonster.rigProfile?.canvas?.height) || 160) * Math.abs(monster.view?.scaleY || 1));
          this.playFxKitAttackPose(monster.view, attackTuning, rigHeight);
        }
        const onComplete = returnsToIdle ? () => {
          if (!monster.alive || (monster.freezeStage || 0) > 0 || rig._activeClipId !== null) return;
          const idle = resolveSkeletalIdleClip(rig.profile);
          if (idle) this.playStudioSkeletalRig(rig, idle.id);
        } : null;
        this.playStudioSkeletalRig(rig, clip.id, onComplete);
      }
      return;
    }
    const sprite = monster?.monster01Sprite;
    if (!sprite?.active || !monster?.studioMonster) return;
    const action = ["monster-01-bite", "monster-01-hit", "monster-01-death"].includes(key) ? "attack"
      : ["monster-01-walk", "monster-01-run"].includes(key) ? "move" : "idle";
    const atlasAnimationName = resolveStudioAtlasAnimationName(monster.studioMonster, action);
    const animationKey = "studio-monster-" + monster.studioMonster.id + "-" + (atlasAnimationName || action);
    if (action === "attack" && !force && monster.hitAnimUntil > this.time.now) return;
    if (this.anims.exists(animationKey)) {
      const currentKey = sprite.anims.currentAnim?.key;
      const startAnimation = force || currentKey !== animationKey || !sprite.anims.isPlaying;
      if (startAnimation) {
        sprite.play(animationKey);
        if (key === "monster-01-bite") {
          const attackTuning = resolveFxKitAttackRuntime(monster.studioMonster.fxProfile?.profile);
          if (attackTuning.shake > 0) this.cameras.main.shake(140, attackTuning.shake);
          const baseAnimationDuration = Number(sprite.anims?.currentAnim?.duration) || 0;
          if (attackTuning.durationMs && baseAnimationDuration > 0) {
            sprite.anims.timeScale = Math.max(0.25, Math.min(3, baseAnimationDuration / attackTuning.durationMs));
          }
          if (Array.isArray(attackTuning.keys) && attackTuning.keys.length > 1 && attackTuning.durationMs) {
            const base = { x: sprite.x, y: sprite.y, rotation: sprite.rotation, scaleX: sprite.scaleX, scaleY: sprite.scaleY };
            const referenceHeight = Math.max(32, Number(sprite.displayHeight) || Number(sprite.height) || 100);
            this.tweens.addCounter({
              from: 0, to: 1, duration: attackTuning.durationMs, ease: "Linear",
              onUpdate: (tween) => {
                if (!sprite.active) return;
                const pose = scalePose(sampleKeys(attackTuning.keys, tween.getValue()), attackTuning.power);
                sprite.setPosition(base.x + pose.x * referenceHeight, base.y + pose.y * referenceHeight);
                sprite.setRotation(base.rotation + pose.r * Math.PI / 180);
                sprite.setScale(base.scaleX * pose.sx, base.scaleY * pose.sy);
              },
              onComplete: () => {
                if (sprite.active) sprite.setPosition(base.x, base.y).setRotation(base.rotation).setScale(base.scaleX, base.scaleY);
              }
            });
          }
          sprite.once("animationcomplete", () => { if (sprite.anims) sprite.anims.timeScale = 1; });
        }
      }
    } else if (action === "move" && this.anims.exists("studio-monster-" + monster.studioMonster.id + "-idle")) {
      sprite.play("studio-monster-" + monster.studioMonster.id + "-idle");
    } else if (action === "idle" && monster.studioMonster.spriteSheet && monster.studioMonster.frameCount > 1) {
      sprite.setFrame(getStudioAtlasFrameName(monster.studioMonster, Number(monster.studioMonster.animationProfile?.idle?.startFrame ?? 0)));
    }
  }

  createMonsterArrivalEffect(spawn, laneGap, archetype) {
    const accent = false ? 0x8fb9ff
      : false ? 0xb9e7f4
      : false ? 0xffc45e
      : 0xd6b27a;
    const scale = PhaserMath.Clamp(laneGap / 108, 0.28, 0.62);
    const cue = this.add.container(spawn.x + 4, spawn.y + 2).setDepth(9 + spawn.y / 1000);
    const shadow = this.add.ellipse(0, 0, 54 * scale, 16 * scale, 0x20180f, 0.36);
    const outer = this.add.ellipse(0, -4 * scale, 58 * scale, 25 * scale, accent, 0);
    outer.setStrokeStyle(Math.max(2, 4 * scale), accent, 0.92);
    const inner = this.add.ellipse(0, -4 * scale, 38 * scale, 15 * scale, 0xffffff, 0);
    inner.setStrokeStyle(Math.max(1, 2 * scale), 0xfff0c7, 0.8);
    cue.add([shadow, outer, inner]);
    cue.setAlpha(0.95).setScale(0.45);
    this.tweens.add({
      targets: cue,
      scale: 1.5,
      alpha: 0,
      duration: false ? 280 : 420,
      ease: "Cubic.easeOut",
      onComplete: () => cue.destroy()
    });

    // A few inexpensive dust puffs sell the arrival without loading new art.
    for (let i = 0; i < 3; i += 1) {
      const puff = this.add.ellipse(
        spawn.x + PhaserMath.Between(-12, 12) * scale,
        spawn.y - PhaserMath.Between(0, 8) * scale,
        10 * scale, 6 * scale, accent, 0.5
      ).setDepth(9 + spawn.y / 1000);
      this.tweens.add({
        targets: puff,
        x: puff.x + PhaserMath.Between(-22, 22) * scale,
        y: puff.y - PhaserMath.Between(10, 24) * scale,
        alpha: 0,
        scale: 0.2,
        duration: 300 + i * 45,
        ease: "Quad.easeOut",
        onComplete: () => puff.destroy()
      });
    }
  }

  spawnMonster(spawnIndex = this.spawnedThisWave, stageEntryOverride = null) {
    const stageEntry = stageEntryOverride || this.getStageMonsterEntry(spawnIndex);
    if (!stageEntry) {
      this.setMessage("No Studio monster is configured for this wave.");
      return false;
    }
    const studioMonster = this.studioMonstersById?.[stageEntry.id] || null;
    if (!studioMonster || !studioMonster.textureKey || !this.textures.exists(studioMonster.textureKey)) {
      this.setMessage("A configured monster is unavailable from the Studio catalog. Check its publication and asset.");
      return false;
    }
    const row = this.simulationRandom.nextInt(0, LANES - 1);
    const archetype = studioMonster.monsterProfile.baseArchetype;
    const baseProfile = getMonsterCombatStats(archetype, this.wave);
    const resolvedProfile = resolveStudioMonsterRuntimeProfile(baseProfile, studioMonster.monsterProfile, studioMonster.combat);
    // Every Studio monster enters the same deterministic combat engine. When
    // no authored overrides exist, derive defaults from its Atlas and resolved
    // Studio damage stats instead of switching to a separate Atlas combat loop.
    studioMonster.unifiedCombatProfile ||= createDefaultUnifiedMonsterCombatProfile(studioMonster, {
      defaultDamage: resolvedProfile.plantDamage,
      defaultCooldownMs: resolvedProfile.attackIntervalMs
    });
    const profile = {
      ...resolvedProfile,
      stageDamageMultiplier: Number.isFinite(Number(stageEntry.damageMultiplier))
        ? Math.max(0, Number(stageEntry.damageMultiplier)) : 1,
      stageAttackIntervalMultiplier: Number.isFinite(Number(stageEntry.attackIntervalMultiplier))
        ? Math.max(0.1, Number(stageEntry.attackIntervalMultiplier)) : 1,
      hp: Math.max(1, Math.round(resolvedProfile.hp * (Number(stageEntry.hpMultiplier) || 1))),
      maxHp: Math.max(1, Math.round(resolvedProfile.maxHp * (Number(stageEntry.hpMultiplier) || 1))),
      speed: resolvedProfile.speed * (Number(stageEntry.speedMultiplier) || 1),
      plantDamage: Math.max(1, Math.round(resolvedProfile.plantDamage * (Number(stageEntry.damageMultiplier) || 1))),
      attackIntervalMs: Math.max(100, Math.round(resolvedProfile.attackIntervalMs * (Number(stageEntry.attackIntervalMultiplier) || 1)))
    };
    const hp = profile.hp;
    const speed = profile.speed;
    const spawn = this.monsterLanePoint(this.spawnLocalX, row);
    const view = this.add.container(spawn.x, spawn.y).setDepth(10 + spawn.y / 1000);
    const perspectiveScale = getLanePerspectiveScale(this.laneYs, row);
    const monsterSizeFactor = PhaserMath.Clamp((Number(studioMonster.combat?.sizePercent) || 100) / 100, 0.25, 10);
    const characterFitSize = REFERENCE_CELL_SIZE * CHARACTER_CELL_OCCUPANCY * perspectiveScale * monsterSizeFactor;
    this.addGroundContactShadow(view, 92 * perspectiveScale * monsterSizeFactor, 22 * perspectiveScale, 0.24);
    if (studioMonster.id) {
      view.setData("studioMonsterId", studioMonster.id);
      view.setData("studioCharacterBounds", { x: 0, y: 0, width: characterFitSize, height: characterFitSize });
    }
    view.setAlpha(0);
    const laneGap = row < LANES - 1
      ? this.laneYs[row + 1] - this.laneYs[row]
      : this.laneYs[row] - this.laneYs[row - 1];

    // All Studio plants and monsters share the same cell-relative artwork box.
    // The source aspect ratio is preserved; authored Studio scale is applied by
    // the outer container after the base artwork has been fitted to the cell.
    const finalScaleX = profile.widthScale;
    const finalScaleY = profile.heightScale;
    view.setScale(finalScaleX, finalScaleY);
    this.createMonsterArrivalEffect(spawn, laneGap, archetype);
    this.vfxManager?.play("spawn-pop", spawn.x, spawn.y + laneGap * 0.18, {
      tint: 0xffe39b,
      count: 6, durationMs: 260, endScale: 1.45
    });
    this.tweens.add({
      targets: view,
      alpha: 1,
      scaleX: finalScaleX * 1.12,
      scaleY: finalScaleY * 1.12,
      duration: 400,
      ease: "Back.Out",
      onComplete: () => {
        if (!view.active) return;
        this.tweens.add({
          targets: view, scaleX: finalScaleX, scaleY: finalScaleY,
          duration: 110, ease: "Sine.easeOut"
        });
      }
    });

    let monsterRecord = null;
    let studioRig = null;
    let studioCutoutRig = null;
    let studioCutoutAnimations = null;
    const customMonsterTexture = studioMonster.textureKey;
    if (studioMonster.cutoutRigProfile?.rig && this.textures.exists(customMonsterTexture)) {
      try {
        const profile = studioMonster.cutoutRigProfile;
        const source = profile.sourceImage;
        const image = this.textures.get(customMonsterTexture).getSourceImage();
        const cropped = document.createElement('canvas');
        cropped.width = source.width;
        cropped.height = source.height;
        const context = cropped.getContext('2d');
        if (!context) throw new Error('Unable to create cutout source canvas.');
        context.drawImage(image, source.offsetX, source.offsetY, source.width, source.height, 0, 0, source.width, source.height);
        const reviewedAnimations = this.isStudioCutoutReview && Array.isArray(profile.availableAnimations)
          ? profile.availableAnimations
          : Array.isArray(profile.reviewedAnimations) ? profile.reviewedAnimations : ["walk"];
        studioCutoutAnimations = Object.create(null);
        for (const animationId of reviewedAnimations) {
          if (profile.rig.animations?.[animationId]) {
            studioCutoutAnimations[animationId] = createCutoutRigDefinition(profile.rig, animationId, { locomotion: profile.locomotion || {} });
          }
        }
        const definition = studioCutoutAnimations.walk || createCutoutRigDefinition(profile.rig, "walk", { locomotion: profile.locomotion || {} });
        const textureKey = 'studio-cutout-' + studioMonster.id + '-' + (this.totalSpawnedMonsters + 1);
        studioCutoutRig = PVZCutoutRig.make(this, textureKey, cropped, definition);
        const pad = Number(profile.rig.pad) || 8;
        const root = profile.rig.root?.pivot || { x: source.width / 2, y: source.height };
        const outputWidth = source.width + pad * 2;
        const outputHeight = source.height + pad * 2;
        const cutoutScale = calculateCutoutUniformScale(outputWidth, outputHeight, { fitWidth: characterFitSize, fitHeight: characterFitSize, baseScale: 1 });
        const displayWidth = outputWidth * cutoutScale;
        const displayHeight = outputHeight * cutoutScale;
        studioCutoutRig.sprite
          .setOrigin((pad + root.x) / outputWidth, (pad + root.y) / outputHeight)
          .setScale(cutoutScale);
        view.setData("studioCharacterBounds", { x: 0, y: 0, width: displayWidth, height: displayHeight });
        view.setData('studioCutoutRig', studioCutoutRig);
      } catch (error) {
        console.warn('Studio cutout rig unavailable; preserving image fallback:', studioMonster.id, error);
        studioCutoutRig?.destroy();
        studioCutoutRig = null;
      }
    }
    if (!studioMonster.singleImageProfile?.enabled && studioMonster.rigProfile && studioMonster.rigPartTextures && !studioCutoutRig) {
      try {
        studioRig = createPhaserSkeletalRig(this, studioMonster.rigProfile, studioMonster.rigPartTextures);
        const canvas = studioRig.profile.canvas;
        const rigScale = calculateCutoutUniformScale(canvas.width, canvas.height, { fitWidth: characterFitSize, fitHeight: characterFitSize, baseScale: 1 });
        const displayWidth = canvas.width * rigScale;
        const displayHeight = canvas.height * rigScale;
        studioRig.root.setPosition(-displayWidth / 2, -displayHeight);
        studioRig.root.setScale((studioMonster.flipX ? -1 : 1) * rigScale, rigScale);
        view.setData("studioCharacterBounds", { x: 0, y: 0, width: displayWidth, height: displayHeight });
        view.add(studioRig.root);
        view.setData("studioSkeletalRig", studioRig);
        const idleClip = resolveSkeletalIdleClip(studioRig.profile) || studioRig.profile.clips[0];
        if (idleClip) this.playStudioSkeletalRig(studioRig, idleClip.id);
      } catch (error) {
        console.warn("Studio monster skeletal rig unavailable; preserving Sprite Sheet fallback:", studioMonster.id, error);
        studioRig = null;
      }
    }
    const customMonsterIdleFrame = getStudioAtlasFrameName(studioMonster, Number(studioMonster.animationProfile?.idle?.startFrame ?? 0));
    const hasMonsterAtlasFrames = Boolean(Array.isArray(studioMonster.atlasFrames) && studioMonster.atlasFrames.length);
    const usesMonsterFrame = hasMonsterAtlasFrames || (studioMonster.spriteSheet && Number(studioMonster.frameCount) > 1);
    const monster01Sprite = studioCutoutRig ? studioCutoutRig.sprite : studioRig ? null
      : (usesMonsterFrame
        ? this.add.sprite(0, 0, customMonsterTexture, customMonsterIdleFrame)
        : this.add.image(0, 0, customMonsterTexture)).setOrigin(0.5, 1).setFlipX(true);
    if (monster01Sprite && this.textures.exists(customMonsterTexture)) {
      const monsterFrame = this.textures.getFrame(customMonsterTexture, usesMonsterFrame ? customMonsterIdleFrame : undefined);
      const visibleFrameSize = hasMonsterAtlasFrames ? getStudioAtlasVisibleFrameSize(studioMonster, "move") : null;
      const artworkFitWidth = visibleFrameSize?.width || monsterFrame.realWidth;
      const artworkFitHeight = visibleFrameSize?.height || monsterFrame.realHeight;
      const artworkScale = calculateUniformFitScale(artworkFitWidth, artworkFitHeight, {
        fitWidth: characterFitSize,
        fitHeight: characterFitSize
      });
      monster01Sprite.setScale(artworkScale);
      view.setData("studioCharacterBounds", {
        x: 0, y: 0,
        width: artworkFitWidth * artworkScale,
        height: artworkFitHeight * artworkScale
      });
    }
    const tierTint = MONSTER_TIER_TINTS[archetype] ?? 0xffffff;
    // Monster visuals must always use the authored monster 01 artwork. Never show
    // the old programmatically drawn creature as a fallback.
    if (monster01Sprite) {
      monster01Sprite.setData("studioMonsterSprite", true);
      view.add(monster01Sprite);
      if(studioMonster.singleImageProfile?.enabled)monster01Sprite.clearTint();
      else monster01Sprite.setTint(tierTint);
      monster01Sprite.setFlipX(Boolean(studioMonster.flipX));
      const idleKey = "studio-monster-" + studioMonster.id + "-idle";
      if (this.anims.exists(idleKey)) monster01Sprite.play(idleKey);
      monster01Sprite.on("animationcomplete", (animation) => {
        if (!monsterRecord || !monsterRecord.alive) return;
        if (animation.key === "studio-monster-" + studioMonster.id + "-attack") this.playMonster01Animation(monsterRecord, "monster-01-idle", true);
      });
    }

    view.setDepth(8);
    // Keep the running test monster 01 level and at a constant visual scale.
    // Other monster archetypes retain their subtle idle wobble.
    if (archetype !== "retired-variant") {
      this.tweens.add({
        targets: view, angle: { from: -2.5, to: 2.5 },
        duration: profile.wobbleDurationMs, ease: "Sine.easeInOut",
        yoyo: true, repeat: -1
      });
    }



    const SPAWN_LOCAL_X = this.spawnLocalX;
    monsterRecord = {
      combatId: `monster-${this.totalSpawnedMonsters + 1}`,
      kind: archetype,
      row, x: spawn.x, y: spawn.y, localX: SPAWN_LOCAL_X, hp,
      widthScale: profile.widthScale,
      heightScale: profile.heightScale,
      speed,
      plantDamage: profile.plantDamage,
      attackInterval: profile.attackIntervalMs,
      incomingDamageMultiplier: profile.incomingDamageMultiplier,
      // The skitter alternates normal movement with short, readable bursts.
      burstCooldown: 0,
      burstRemaining: 0,
      combatProfile: profile,
      studioMonster,
      unifiedCombatState: studioMonster.unifiedCombatProfile ? createUnifiedCombatState() : null,
      unifiedIncomingHit: false,
      unifiedLastVisualState: null,
      unifiedLastAttackId: null,
      studioRig,
      studioCutoutRig,
      studioCutoutAnimations,
      // Monster 01s occasionally hop; this is purely visual and never
      // changes their lane, collision position, or ability to be hit.
      jumpCooldown: 0,
      jumpDuration: 560,
      jumpElapsed: 0,
      isJumping: false,
      maxHp: hp,
      tierTint,
      hitFlashTimer: null, hitStopTimer: null, hitStopRestore: null, hitStopCutoutRestore: null, monster01Sprite, hitAnimUntil: 0,
      attackCooldown: 0, freezeRemainingMs: 0, freezeStage: 0, freezeFrameIndex: 0,
      freezeStageDecayMs: 0, freezeRequiredHits: 5, freezeRecoveryIntervalMs: 400,
      freezeFullHoldMs: 0, freezeRecoveryMs: 0, iceBiteCooldownMs: 3600, frozenTextureKey: null,
      activeStatusEffects: {}, statusEffectModifiers: { speedMultiplier: 1, attackMultiplier: 1, scaleMultiplier: 1, pullStrength: 0, verticalOffset: 0, stunned: false, charmed: false },
      statusEffectVisualState: "", statusBaseScaleX: null, statusBaseScaleY: null, charmed: false,
      frozenAnimationKey: null, frozenSpriteSize: null, alive: true, view, dustTimer: 0,
      replayMoveElapsedMs: 0, replayMoveStartLocalX: SPAWN_LOCAL_X, replayLastMovementTick: Math.floor(this.combatClockMs), replayLastBlockerCol: null,
      knockedPlants: new Set(),
      voiceCooldown: PhaserMath.Between(4200, 8500)
    };
    if (studioCutoutRig) {
      studioCutoutRig.onComplete((stateId) => {
        if (!monsterRecord?.alive || stateId === "death") return;
        if (stateId === "attack" && monsterRecord.isEating) {
          studioCutoutRig.restart().play(1);
          return;
        }
        this.playMonster01Animation(monsterRecord, "monster-01-idle", true);
      });
    }
    if (monster01Sprite?.active) {
      try {
        monsterRecord.pvzStatusFx = this.attachPVZStatusEffects(monsterRecord, monster01Sprite);
      } catch (error) {
        console.warn("PVZ status effect attachment unavailable; using shared VFX fallback:", error);
        monsterRecord.pvzStatusFx = null;
      }
    } else monsterRecord.pvzStatusFx = null;
    if (studioCutoutRig && monsterRecord.pvzStatusFx) studioCutoutRig.link(monsterRecord.pvzStatusFx);
    this.monsters.push(monsterRecord);
    this.monsterEvents?.attach(monsterRecord, studioMonster.monsterBehavior);
    const runtimeBehavior = hydrateUniversalMonsterBehavior(studioMonster, studioMonster.monsterProductionProfile?.behavior || studioMonster.monsterBehavior);
    this.monsterEvents?.attach(monsterRecord, runtimeBehavior);
    this.emitMonsterEvent(monsterRecord, "spawn");
    this.recordStudioTestEvent("spawn", "monster");
    this.recordStudioMonsterTestScenario(monsterRecord, "spawn");
    if (this.isStudioPlaytest && monsterRecord.studioMonster?.id === this.studioMonsterTestId && typeof window !== "undefined" && window.parent !== window) {
      window.parent.postMessage({ type: "farm-monster-test-monster-ready", assetId: this.studioMonsterTestId, sessionId: this.studioMonsterTestSessionId }, window.location.origin);
    }
    this.startEntityEffects(monsterRecord, this.effectIdsForMonster(monsterRecord), monsterRecord.view, -1);
    this.recordCombatEvent("monster_spawned", {
      monsterId: monsterRecord.combatId, wave: this.wave, spawnIndex, row, archetype,
      hp, speed, localX: this.spawnLocalX
    });
    return true;
  }

  knockBackPlant(plant, monster) {
    if (!plant?.alive || !plant.view?.active) return;

    // A creature passing a plant jolts it away from the direction of travel.
    // Keep its logical grid position unchanged; this is a short impact animation.
    const view = plant.view;
    const perspectiveGap = plant.row < LANES - 1
      ? this.laneYs[plant.row + 1] - this.laneYs[plant.row]
      : this.laneYs[plant.row] - this.laneYs[plant.row - 1];
    const shove = PhaserMath.Clamp(perspectiveGap * 0.24, 9, 19);
    this.tweens.add({
      targets: view,
      x: view.x + shove,
      y: view.y - shove * 0.28,
      angle: PhaserMath.Between(-9, 9),
      scaleX: 1.08,
      duration: 105,
      ease: "Cubic.easeOut",
      yoyo: true,
      hold: 35,
      onComplete: () => {
        if (view.active) view.setAngle(0).setScale(1, view.scaleY);
      }
    });
    plant.lastKnockbackAt = this.time.now;
    this.playMonsterLandSound();
  }

  playStudioAnimationState(view, asset, kind, requestedState, options = {}) {
    if (!view?.active || (!asset?.stateAnimationTextureKeys && !asset?.atlasAnimations)) return false;
    const sprite = view.list?.find((child) =>
      child?.active && (child.getData?.("studioPlantSprite") || child.getData?.("studioMonsterSprite"))
    );
    if (!sprite?.active) return false;

    const states = new Map([
      ...Object.entries(asset.stateAnimations || {}),
      ...(Array.isArray(asset.animationStates)
        ? asset.animationStates.filter((item) => item?.id).map((item) => [item.id, item])
        : [])
    ]);
    const availableStates = [...states.keys()].filter((id) =>
      Boolean(asset.stateAnimationTextureKeys?.[id] && this.textures.exists(asset.stateAnimationTextureKeys[id]))
    );
    const atlasStates = ["idle", "move", "walk", "run", "attack", "hit", "hurt", "death", "spawn", "victory", ...Object.keys(asset.atlasAnimations || {})]
      .filter((state) => resolveStudioAtlasAnimationName(asset, state));
    const resolvedStates = [...new Set([...availableStates, ...atlasStates])];
    if (!resolvedStates.length) return false;

    const currentState = sprite.getData?.("studioAnimationState") || "";
    const currentAnimation = sprite.anims?.currentAnim;
    const currentAnimationKey = currentAnimation?.key || "";
    const currentPlaying = Boolean(sprite.anims?.isPlaying);
    const currentLoop = Number(currentAnimation?.repeat) < 0;
    const now = Number(this.time?.now) || 0;
    let hitUntil = Number(sprite.getData?.("studioHitStateUntil")) || 0;

    if (requestedState === "hit") {
      const hit = states.get("hit") || {};
      const frameCount = Math.max(1, Number(hit.frameCount) || Number(hit.rows || 1) * Number(hit.columns || 1));
      const fps = Math.max(1, Math.min(30, Number(hit.fps) || 10));
      const duration = hit.loop === false
        ? Math.max(180, Math.min(1400, frameCount / fps * 1000))
        : 260;
      hitUntil = now + duration;
      sprite.setData("studioHitStateUntil", hitUntil);
    }

    const resolvedState = resolveCharacterAnimationState({
      requestedState,
      availableStates: resolvedStates,
      currentState,
      currentPlaying,
      currentLoop,
      now,
      hitUntil,
      alive: requestedState !== "death",
      attacking: requestedState === "attack",
      moving: requestedState === "walk" || requestedState === "run"
    });
    if (!resolvedState) return false;
    const movementSpeedLevel = kind === "monster"
      ? Math.max(1, Math.min(10, Number(asset.unifiedCombatProfile?.movement?.speedLevel) || 1))
      : 1;
    if (sprite.anims) sprite.anims.timeScale = ["walk", "run"].includes(resolvedState) ? movementSpeedLevel : 1;
    if (kind === "monster" && currentState !== resolvedState) {
      this.playAtlasCharacterAudio(asset, resolvedState, view);
    }

    const textureKey = asset.stateAnimationTextureKeys?.[resolvedState];
    const state = states.get(resolvedState) || {};
    const animationKey = "studio-" + kind + "-" + asset.id + "-state-" + resolvedState;
    if (!textureKey || !this.textures.exists(textureKey)) {
      const atlasAnimationName = resolveStudioAtlasAnimationName(asset, resolvedState);
      const atlasKeyPrefix = kind === "monster" ? "studio-monster-" + asset.id : "studio-" + asset.id;
      const atlasAnimationKey = atlasAnimationName ? atlasKeyPrefix + "-" + atlasAnimationName : "";
      if (!atlasAnimationKey || !this.anims.exists(atlasAnimationKey)) return false;
      if (sprite.anims?.currentAnim?.key !== atlasAnimationKey || !sprite.anims?.isPlaying) sprite.play(atlasAnimationKey);
      sprite.setData("studioAnimationState", resolvedState);
      return true;
    }

    if (this.anims.exists(animationKey)) {
      const forceRestart = options?.restart === true && resolvedState === requestedState;
      if (shouldPlayCharacterAnimation({
        currentState,
        resolvedState,
        currentAnimationKey,
        animationKey,
        currentPlaying,
        currentLoop,
        forceRestart
      })) {
        sprite.play(animationKey);
      }
    } else {
      // A one-frame state is a valid authored pose, not a missing animation.
      // Switch to its texture directly when Phaser has no timeline to play.
      if (sprite.texture?.key !== textureKey || sprite.frame?.name !== "0") {
        sprite.anims?.stop();
        sprite.setTexture(textureKey, "0");
      }
    }
    sprite.setData("studioAnimationState", resolvedState);
    if (resolvedState !== "hit" && now >= hitUntil) sprite.setData("studioHitStateUntil", 0);
    return true;
  }

  applySingleImageMonsterMotion(monster, deltaMs = 0) {
    const asset=monster?.studioMonster,profile=asset?.singleImageProfile;
    const sprite=monster?.monster01Sprite||monster?.view?.list?.find((child)=>child?.active&&child.getData?.("studioMonsterSprite"));
    if(!profile?.enabled||!sprite?.active)return;
    const fxMove=asset.fxProfile?.profile?.move||null;
    const fxAttack=resolveFxKitAttackRuntime(asset.fxProfile?.profile);
    const signature=[profile.templateId,profile.intensity,profile.speed,profile.idle,profile.locomotion,profile.attack,profile.hurt,profile.death,profile.spawn,profile.jump,JSON.stringify(profile.motionOverrides||{}),JSON.stringify(profile.stateMotionOverrides||{}),JSON.stringify(profile.states||{}),asset.fxProfile?.updatedAt||"",fxMove?.speed||"",fxMove?.bob||"",fxMove?.tilt||"",fxAttack?.preset||"",fxAttack?.durationMs||""].join(":");
    if(!monster.singleImageMotion||monster.singleImageMotion.signature!==signature){
      monster.singleImageMotion?.controller?.destroy?.();
      monster.singleImageMotion={signature,controller:createFullSpriteMotionController({archetype:"monster",profile:{...profile,idle:fxMove?false:profile.idle,locomotion:fxMove?false:profile.locomotion,attack:fxAttack?.keys?.length?false:profile.attack},overrides:{...(profile.motionOverrides||{}),...(fxAttack?.durationMs?{attack:{...(profile.motionOverrides?.attack||{}),duration:fxAttack.durationMs}}:{})}}),sprite,phase:0,attackElapsed:0,textureKey:sprite.texture?.key,displayWidth:Math.max(1,Number(sprite.displayWidth)||Number(sprite.width)||100),displayHeight:Math.max(1,Number(sprite.displayHeight)||Number(sprite.height)||100),base:{x:sprite.x,y:sprite.y,rotation:sprite.rotation,scaleX:sprite.scaleX,scaleY:sprite.scaleY},referenceHeight:Math.max(32,Number(sprite.displayHeight)||Number(sprite.height)||100)};
    }
    const now=Number(this.time?.now)||0;
    const movementState=resolveCharacterMovementState({speed:monster.speed,runThreshold:Math.max(12,(Number(monster.combatProfile?.maxSpeed)||30)*.6),availableStates:["walk","run","idle"]})||"idle";
    const resolvedVisualState=resolveSingleImageMonsterVisualState({
      alive:monster.alive,freezeStage:monster.freezeStage,
      status:monster.singleImageStatus,statusUntil:monster.singleImageStatusUntil,
      hitUntil:monster.hitAnimUntil,now,isEating:monster.isEating,
      isJumping:monster.isJumping,movementState
    });
    if (["idle","walk","run","jump"].includes(resolvedVisualState) && resolvedVisualState !== monster.lastMonsterMovementState) {
      if (monster.lastMonsterMovementState === "jump" && resolvedVisualState !== "jump") this.emitMonsterEvent(monster, "land");
      this.emitMonsterEvent(monster, resolvedVisualState);
      monster.lastMonsterMovementState = resolvedVisualState;
    }
    const statusHasPriority=["hit","burn","freeze","electric-shock","poison","stun-stars","explosion","death"].includes(resolvedVisualState);
    const authoredMotion=resolveSingleImageMonsterAuthoredMotion({eventMotion:monster.eventMotion,resolvedVisualState,statusHasPriority,alive:monster.alive,now,jumpEnabled:isSingleImageMonsterJumpEnabled(profile)});
    if(monster.eventMotion&&!authoredMotion&&now>=monster.eventMotion.until)monster.eventMotion=null;
    const visualState=authoredMotion?.state||resolvedVisualState;
    if (visualState === "run" || visualState === "jump") this.recordStudioMonsterTestScenario(monster, visualState);
    const hasSingleImageState=Boolean(asset.stateAnimations?.[visualState]||asset.animationStates?.some?.((state)=>state?.id===visualState))&&profile.states?.[visualState]!==false;
    if(hasSingleImageState)this.playStudioAnimationState(monster.view,asset,"monster",visualState);
    else if(sprite.getData?.("studioAnimationState")&&sprite.getData("studioAnimationState")!=="death"){
      if(asset.textureKey&&this.textures.exists(asset.textureKey))sprite.setTexture(asset.textureKey);
      sprite.setData("studioAnimationState","");
    }
    const motionState=resolveSingleImageMonsterMotionState(visualState);
    const previousState=monster.singleImageMotion.controller.state;
    if(motionState==="attack"&&previousState!=="attack")monster.singleImageMotion.attackElapsed=0;
    else if(motionState==="attack")monster.singleImageMotion.attackElapsed+=Math.max(0,Number(deltaMs)||0)*profile.speed;
    monster.singleImageMotion.controller.setState(motionState,{restart:false});
    const baseSpeed=Math.max(1,Number(monster.combatProfile?.maxSpeed)||30);
    const movementSpeedLevel = Math.max(1, Math.min(10, Number(monster.studioMonster?.unifiedCombatProfile?.movement?.speedLevel) || 1));
    const movementTempo=fxMove?movementSpeedLevel:(["walk","run"].includes(visualState)?Math.max(.5,Math.min(10,((Number(monster.speed)||baseSpeed)/baseSpeed)*movementSpeedLevel)):1);
    const pose=monster.singleImageMotion.controller.update(deltaMs*movementTempo,{motionOverride:authoredMotion?.override||profile.stateMotionOverrides?.[visualState],enabled:profile.states?.[visualState]!==false});
    if(!pose||!sprite.active)return;
    const motion=monster.singleImageMotion,textureKey=sprite.texture?.key;
    if(motion.textureKey!==textureKey){
      const fitScale=Math.min(motion.displayWidth/Math.max(1,Number(sprite.width)||1),motion.displayHeight/Math.max(1,Number(sprite.height)||1));
      sprite.setScale(fitScale,fitScale);
      motion.base.scaleX=sprite.scaleX;motion.base.scaleY=sprite.scaleY;motion.textureKey=textureKey;
    }
    const base=motion.base,height=motion.referenceHeight;
    let x=pose.x,y=pose.y,rotation=pose.rotation,sx=pose.sx,sy=pose.sy;
    if(profile.enabled&&fxMove&&((visualState==="idle"&&profile.idle)||(["walk","run"].includes(visualState)&&profile.locomotion))){
      const idleAmp=Math.max(0,Math.min(1,Number(fxMove.idleAmp??.25)));
      const speedFactor=Math.max(0,Math.min(1.6,(Number(monster.speed)||0)/Math.max(1,Number(fxMove.refSpeed)||60)));
      const tempo=visualState==="idle"?1:Math.max(.5,Math.min(10,speedFactor*movementSpeedLevel));
      monster.singleImageMotion.phase+=Math.max(0,Number(deltaMs)||0)/1000*Math.max(0,Number(fxMove.speed)||0)*profile.speed*tempo;
      const amplitude=(idleAmp+(1-idleAmp)*speedFactor)*profile.intensity;
      const offset=moveOffsets(fxMove,monster.singleImageMotion.phase,amplitude);
      x+=offset.x*height;y+=offset.y*height;rotation+=offset.r;sx*=offset.sx;sy*=offset.sy;
    }
    if(profile.enabled&&profile.attack&&motionState==="attack"&&fxAttack?.keys?.length&&fxAttack.durationMs){
      const attackPose=scalePose(sampleKeys(fxAttack.keys,Math.min(1,monster.singleImageMotion.attackElapsed/fxAttack.durationMs)),fxAttack.power*profile.intensity);
      x+=attackPose.x*height;y+=attackPose.y*height;rotation+=attackPose.r;sx*=attackPose.sx;sy*=attackPose.sy;
    }
    const maxMotionX=Math.max(18,height*.35),maxMotionY=Math.max(24,height*.45);
    sprite.setPosition(base.x+PhaserMath.Clamp(x,-maxMotionX,maxMotionX),base.y+PhaserMath.Clamp(y,-maxMotionY,maxMotionY));
    sprite.setRotation(base.rotation+rotation*Math.PI/180);
    sprite.setScale(base.scaleX*sx,base.scaleY*sy);
    sprite.setAlpha?.(pose.alpha);
    if(motionState==="attack"&&pose.complete){monster.singleImageMotion.controller.setState("attack");monster.singleImageMotion.attackElapsed=0;}
  }

  applyFxKitMonsterMotion(monster, deltaMs = 0) {
    const asset = monster?.studioMonster;
    const move = asset?.fxProfile?.profile?.move;
    if (!asset) return;
    if(asset.singleImageProfile?.enabled&&asset.singleImageProfile.mode==="single-image"){
      this.applySingleImageMonsterMotion(monster,deltaMs);
      return;
    }
    if(monster.hitAnimUntil>this.time.now)return;
    const movementState = monster.isEating ? "attack" : (monster.isJumping && asset.stateAnimationTextureKeys?.jump ? "jump"
      : resolveCharacterMovementState({
        speed: monster.speed,
        runThreshold: Math.max(12, (Number(monster.combatProfile?.maxSpeed) || 30) * 0.6),
        availableStates: Object.keys(asset.stateAnimationTextureKeys || {})
      }) || "idle");
    this.playStudioAnimationState(monster.view, asset, "monster", movementState);
    if (!move || monster.isEating) return;
    const idleAmplitude = Math.max(0, Math.min(1, Number(move.idleAmp ?? 0.25)));
    const speedFactor = Math.max(0, Math.min(1.6, (Number(monster.speed) || 0) / Math.max(1, Number(move.refSpeed) || 60)));
    const amplitude = idleAmplitude + (1 - idleAmplitude) * Math.max(0, Math.min(1, speedFactor));
    if (monster.studioRig) {
      this.applyFxKitRootMotion(monster, asset, deltaMs, amplitude);
      return;
    }
    const sprite = monster?.monster01Sprite || monster?.view?.list?.find((child) =>
      child?.active && child.getData?.("studioMonsterSprite")
    );
    if (!sprite?.active) return;
    let state = monster.fxKitMotion;
    if (!state || state.sprite !== sprite) {
      state = monster.fxKitMotion = {
        sprite, phase: 0,
        base: { x: sprite.x, y: sprite.y, rotation: sprite.rotation, scaleX: sprite.scaleX, scaleY: sprite.scaleY },
        referenceHeight: Math.max(32, Number(sprite.displayHeight) || Number(sprite.height) || 100)
      };
    }
    state.phase += (Math.max(0, deltaMs) / 1000) * Math.max(0, Number(move.speed) || 0);
    const offset = moveOffsets(move, state.phase, amplitude);
    const height = state.referenceHeight;
    sprite.setPosition(state.base.x + offset.x * height, state.base.y + offset.y * height);
    sprite.setRotation(state.base.rotation + offset.r * Math.PI / 180);
    sprite.setScale(state.base.scaleX * offset.sx, state.base.scaleY * offset.sy);
  }

  playUnifiedMonsterAtlasAnimation(monster, state) {
    const asset = monster?.studioMonster;
    const choices = {
      WALK: ["walk", "move", "run", "idle"],
      ATTACK: ["attack"],
      RECOVER: ["idle", "walk", "move"],
      HURT: ["hurt", "hit", "idle"],
      DEATH: ["death", "idle"]
    }[state] || [];
    for (const name of choices) {
      if (!asset?.atlasAnimations?.[name]) continue;
      if (this.playStudioAnimationState(monster.view, asset, "monster", name)) return true;
    }
    return false;
  }

  getUnifiedMonsterFrameMetrics(monster) {
    const view = monster?.view;
    const sprite = view?.list?.find((child) => child?.frame?.data?.sourceSize) || view?.list?.find((child) => child?.frame) || (view?.frame ? view : null);
    const frame = sprite?.frame;
    const visibleBounds = sprite?.getBounds?.() || view?.getBounds?.();
    return resolveUnifiedMonsterFrameGeometry({
      visibleBounds,
      frameData: frame?.data || {},
      fallbackFrameWidthPx: frame?.realWidth || frame?.width,
      fallbackFrameHeightPx: frame?.realHeight || frame?.height,
      spriteScaleX: sprite?.scaleX ?? 1,
      spriteScaleY: sprite?.scaleY ?? 1,
      parentScaleX: sprite === view ? 1 : (view?.scaleX ?? 1),
      parentScaleY: sprite === view ? 1 : (view?.scaleY ?? 1),
      flipX: Boolean(sprite?.flipX || monster?.studioMonster?.flipX)
    });
  }

  updateUnifiedCombatMonster(monster, deltaMs, statusModifiers) {
    const profile = monster?.studioMonster?.unifiedCombatProfile;
    if (!profile || !monster?.alive || !monster.view?.active) return;
    const state = monster.unifiedCombatState || (monster.unifiedCombatState = createUnifiedCombatState());
    const frameMetrics = this.getUnifiedMonsterFrameMetrics(monster);
    // Pixel-to-lane conversion is used only for sprite collision bounds.
    // Authored attack range is resolved separately from calibrated grid cells.
    const lanePixelStep = Math.max(0.01, Math.abs(
      this.monsterLanePoint(monster.localX + 1, monster.row).x - this.monsterLanePoint(monster.localX, monster.row).x
    ));
    const collision = resolveUnifiedCollisionBounds({
      frameWidthPx: frameMetrics.frameWidthPx,
      scale: frameMetrics.scaleX,
      collision: profile.collision
    });
    const collisionOffset = collision.offsetXPx * (frameMetrics.flipX ? -1 : 1);
    const attackerLocalX = this.worldToLane({
      x: frameMetrics.centerX + collisionOffset,
      y: frameMetrics.centerY
    }).localX;
    const attackerHalfWidth = collision.widthPx * 0.5 / lanePixelStep;
    const isCharmed = Boolean(statusModifiers.charmed);
    // monster.x/y are the lane-ground anchor produced by monsterLanePoint,
    // not the visual sprite center (which may move due to Atlas trim/offsets).
    const attackerCell = this.resolveCombatGridCell(monster.x, monster.y, monster.combatGridCell);
    monster.combatGridCell = attackerCell;
    const attackerColumn = attackerCell.col;
    const resolveTargetColumn = (candidate) => {
      if (!isCharmed && Number.isInteger(candidate?.col)) return PhaserMath.Clamp(candidate.col, 0, COLUMNS - 1);
      const targetCell = this.resolveCombatGridCell(candidate?.x, candidate?.y, candidate?.combatGridCell);
      candidate.combatGridCell = targetCell;
      return targetCell.col;
    };
    const combatTargets = isCharmed
      ? this.monsters.filter((candidate) => candidate !== monster && candidate.alive &&
          !candidate.charmed && candidate.row === monster.row &&
          (candidate.localX > monster.localX || resolveTargetColumn(candidate) === attackerColumn) &&
          candidate.view?.active)
      : this.plants.filter((plant) => plant?.alive && plant.view?.active &&
          (profile.targeting?.blockersOnly === false ||
            plant.studioPlant?.combat?.mode === "blocker" ||
            plant.studioPlant?.combat?.blocksMonsters === true) &&
          !monster.testArenaSuppressAttacks);
    const distanceToTarget = (candidate) => {
      if (!candidate?.view?.active) return Infinity;
      if (isCharmed) {
        const visualBounds = candidate.view.getBounds();
        const targetBounds = resolveUnifiedTargetBodyBounds({
          characterBounds: candidate.view.getData?.("studioCharacterBounds"),
          centerX: candidate.view.x,
          scaleX: candidate.view.scaleX,
          fallbackBounds: visualBounds
        }) || visualBounds;
        return resolveUnifiedEdgeDistance({
          attackerX: frameMetrics.centerX,
          targetX: targetBounds.centerX,
          attackerWidthPx: collision.widthPx,
          targetWidthPx: targetBounds.width,
          attackerOffsetXPx: collisionOffset
        });
      }
      // Authored range stages are measured in actual board columns, not
      // sprite/body edge pixels. In particular, stage 1 (zero) is valid only
      // while the monster and plant occupy the exact same grid cell.
      const targetColumn = resolveTargetColumn(candidate);
      const horizontalCellDistance = resolveUnifiedGridCellDistance({
        attackerColumn,
        targetColumn,
        cellSizePx: 1
      });
      if (profile.targeting?.laneOnly !== false) return horizontalCellDistance;
      const verticalCellDistance = Math.abs((Number(candidate.row) || 0) - monster.row);
      return Math.hypot(horizontalCellDistance, verticalCellDistance);
    };
    const laneOnly = profile.targeting?.laneOnly !== false;
    const targetDirection = isCharmed ? 1 : -1;
    const sameCellTarget = laneOnly
      ? combatTargets
          .filter((candidate) => candidate.alive && candidate.row === monster.row &&
            candidate.view?.active && resolveTargetColumn(candidate) === attackerColumn)
          .sort((left, right) => {
            const leftX = isCharmed ? left.localX : this.worldToLane(left).localX;
            const rightX = isCharmed ? right.localX : this.worldToLane(right).localX;
            return Math.abs(leftX - monster.localX) - Math.abs(rightX - monster.localX);
          })[0] || null
      : null;
    const target = sameCellTarget || (laneOnly
      ? selectNearestLaneTarget({
          targets: combatTargets.filter((candidate) => candidate.row === monster.row),
          row: monster.row,
          attackerLocalX,
          attackerHalfWidth,
          targetLocalX: (candidate) => isCharmed ? candidate.localX : this.worldToLane(candidate).localX,
          targetRow: (candidate) => candidate.row,
          targetHalfWidth: (candidate) => {
            const visualBounds = candidate.view.getBounds();
            const bodyBounds = resolveUnifiedTargetBodyBounds({
              characterBounds: candidate.view.getData?.("studioCharacterBounds"),
              centerX: candidate.view.x,
              scaleX: candidate.view.scaleX,
              fallbackBounds: visualBounds
            }) || visualBounds;
            return bodyBounds.width * 0.5 / lanePixelStep;
          },
          direction: targetDirection,
          isValid: (candidate) => candidate?.alive && candidate.view?.active
        })
      : combatTargets.filter((candidate) => isCharmed
          ? candidate.localX > monster.localX
          : this.worldToLane(candidate).localX < monster.localX)
          .sort((left, right) => distanceToTarget(left) - distanceToTarget(right))[0] || null);
    const distance = target ? distanceToTarget(target) : Infinity;
    const hurtClip = profile.clips?.states?.hurt;
    const hurtDurationMs = hurtClip
      ? ((hurtClip.endFrame - hurtClip.startFrame + 1) / profile.clips.fps) * 1000
      : 0;
    const attackMultiplier = Number.isFinite(Number(statusModifiers.attackMultiplier))
      ? Number(statusModifiers.attackMultiplier) : 1;
    const stageDamageValue = Number(monster.combatProfile?.stageDamageMultiplier);
    const stageDamageMultiplier = Number.isFinite(stageDamageValue) ? Math.max(0, stageDamageValue) : 1;
    const stageAttackIntervalMultiplier = Math.max(0.1,
      Number(monster.combatProfile?.stageAttackIntervalMultiplier) || 1);
    const linkedProjectile = normalizeStudioMonsterProjectile(monster.studioMonster);
    const projectileTextureKey = monster.studioMonster.projectileTextureKey ||
      monster.studioMonster.fxLoadoutProjectileTextureKey ||
      monster.studioMonster.combat?.projectile?.key ||
      null;
    const hasUsableProjectile = Boolean(
      linkedProjectile?.assetId && linkedProjectile?.path && projectileTextureKey
    );
    const rangeProfile = {
      ...profile,
      attacks: profile.attacks.map((attack) => {
        const cooldownMs = Math.max(100, Math.round((Number(attack.cooldownMs) || 0) * stageAttackIntervalMultiplier));
        // A stale projectile attack must never survive after its weapon is detached.
        // Unarmed monsters fall back to a contact bite, not an implicit ranged attack.
        const usableAttack = attack.means === "projectile" && !hasUsableProjectile
          ? { ...attack, means: "bite", projectile: null, rangeStage: 1, minRange: 0 }
          : attack;
        const rangeStage = usableAttack.rangeStage ?? 1;
        // Both ranged and contact attacks use the range authored for this
        // attack in Atlas. Projectile speed/flight never expands target range.
        return rangeStage >= 1 && rangeStage <= 8
          ? { ...usableAttack, rangeStage, minRange: usableAttack.means === "projectile" ? 0 : usableAttack.minRange, cooldownMs,
              maxRange: resolveUnifiedGridAttackRangeUnits({ ...usableAttack, rangeStage }) }
          : { ...usableAttack, rangeStage, cooldownMs };
      })
    };
    const charmedRange = Math.max(28, Number(monster.combatProfile?.attackRange) || 75);
    const effectiveProfile = isCharmed
      ? {
          ...rangeProfile,
          targeting: { ...rangeProfile.targeting, laneOnly: true },
          movement: { ...rangeProfile.movement, onNoTarget: "hold" },
          attacks: rangeProfile.attacks.map((attack) => ({
            ...attack, rangeStage: undefined, range: "close", means: "bite",
            minRange: 0, maxRange: charmedRange, projectile: null
          }))
        }
      : {
          ...rangeProfile,
          // Losing the last plant must never leave a monster idling forever.
          // Resume movement after a locked target dies and keep advancing toward
          // the farmhouse when its lane has no remaining valid targets.
          movement: {
            ...rangeProfile.movement,
            onNoTarget: "advance",
            resumeAfterTargetLost: true
          }
        };
    const canAttack = attackMultiplier > 0 && !statusModifiers.stunned;
    const runtimeProfile = canAttack || (state.phase === "attacking" && !statusModifiers.stunned)
      ? effectiveProfile
      : { ...effectiveProfile, attacks: effectiveProfile.attacks.map((attack) => ({ ...attack, enabled: false })) };
    const result = advanceUnifiedCombat(state, {
      profile: runtimeProfile,
      deltaMs: Math.max(0, Number(deltaMs) || 0),
      target,
      distance,
      getDistanceToTarget: distanceToTarget,
      targetIsAlive: (candidate) => combatTargets.includes(candidate) &&
        candidate.alive && (laneOnly === false || candidate.row === monster.row) && candidate.view?.active,
      attackerAlive: monster.alive && monster.hp > 0,
      incomingHit: monster.unifiedIncomingHit === true,
      hurtDurationMs
    });
    monster.unifiedIncomingHit = false;

    for (const event of result.events) {
      if (event.type === "attack-start") {
        monster.unifiedLastAttackId = event.attackId;
        if (monster.isJumping) {
          monster.isJumping = false;
          monster.jumpElapsed = 0;
          if (monster.monster01Sprite?.active) monster.monster01Sprite.y = 0;
        }
        const attackConfig = profile.attacks.find((attack) => attack.id === event.attackId);
        const authoredAttack = this.emitMonsterEvent(monster, "attack", { target: event.target, soundOnly: true });
        if (!authoredAttack.hasSound && attackConfig?.means !== "projectile") this.playMonsterBiteSound();
        this.playEffects(this.effectIdsForMonster(monster), "fire", this.effectPoint(monster.view), {
          facing: isCharmed ? 1 : -1
        });
        this.recordStudioMonsterTestScenario(monster, "attack");
        const animationId = attackConfig?.atlasAnimation ||
          (monster.studioMonster?.atlasAnimations?.[event.attackId] ? event.attackId : "attack");
        if (!this.playStudioAnimationState(monster.view, monster.studioMonster, "monster", animationId)) {
          this.playMonster01Animation(monster, "monster-01-bite", true);
        }
        monster.unifiedLastVisualState = "attacking";
        continue;
      }
      if (event.type === "hurt-start") {
        if (!this.playUnifiedMonsterAtlasAnimation(monster, "HURT")) {
          this.playMonster01Animation(monster, "monster-01-hit", true);
        }
        monster.unifiedLastVisualState = "hurt";
        continue;
      }
      if (event.type === "death") {
        if (!this.playUnifiedMonsterAtlasAnimation(monster, "DEATH")) {
          this.playMonster01Animation(monster, "monster-01-death", true);
        }
        monster.unifiedLastVisualState = "dead";
        continue;
      }
      if (event.type === "attack-complete") {
        monster.unifiedLastAttackId = null;
        monster.unifiedLastVisualState = null;
        continue;
      }
      if (event.type === "projectile-spawn") {
        const projectileAttack = frameMetrics.flipX
          ? mirrorUnifiedAttackGeometry(event.attackConfig)
          : event.attackConfig;
        const spawnPoint = {
          x: frameMetrics.left + frameMetrics.width * projectileAttack.spawnPointPct.x / 100,
          y: frameMetrics.top + frameMetrics.height * projectileAttack.spawnPointPct.y / 100
        };
        this.fireMonsterLoadoutProjectile(monster, event.target, {
          ...(event.projectile || {}),
          damage: event.damage * attackMultiplier * stageDamageMultiplier,
          damageMultiplier: 1,
          spawnPoint,
          maxTargets: event.maxTargets,
          pierce: event.pierce,
          unifiedCombat: true,
          effects: event.effects
        });
        continue;
      }
      if (event.type === "direct-attack-release") {
        const attack = frameMetrics.flipX
          ? mirrorUnifiedAttackGeometry(event.attackConfig)
          : event.attackConfig;
        const hit = resolveUnifiedHitAreaBounds({
          frameWidthPx: frameMetrics.frameWidthPx,
          frameHeightPx: frameMetrics.frameHeightPx,
          scaleX: frameMetrics.scaleX,
          scaleY: frameMetrics.scaleY,
          hitAreaPct: attack.hitAreaPct
        });
        const hitLeft = frameMetrics.left + hit.x;
        const hitTop = frameMetrics.top + hit.y;
        const hitRight = hitLeft + hit.widthPx;
        const hitBottom = hitTop + hit.heightPx;
        const hitTargets = combatTargets.filter((plant) => {
          if (!plant?.alive || (laneOnly && plant.row !== monster.row) || !plant.view?.active) return false;
          const bounds = plant.view.getBounds();
          return hitLeft < bounds.right && hitRight > bounds.left &&
            hitTop < bounds.bottom && hitBottom > bounds.top;
        });
        // The unified engine has already selected and range-validated this
        // target. The authored hit rectangle describes the strike zone, but
        // must not cancel a valid grid-range attack merely because Atlas art
        // has transparent padding or a short local hit rectangle.
        const selectedTarget = event.target;
        if (selectedTarget?.alive && selectedTarget.view?.active &&
            (!laneOnly || selectedTarget.row === monster.row) &&
            distanceToTarget(selectedTarget) >= Number(attack.minRange || 0) &&
            distanceToTarget(selectedTarget) <= Number(attack.maxRange)) {
          hitTargets.push(selectedTarget);
        }
        const uniqueHitTargets = [...new Set(hitTargets)].sort((left, right) =>
          Math.abs(left.view.getBounds().centerX - frameMetrics.centerX) -
          Math.abs(right.view.getBounds().centerX - frameMetrics.centerX)
        ).slice(0, Math.max(1, Number(event.maxTargets) || 1));
        for (const plant of uniqueHitTargets) {
          const targetBounds = plant.view.getBounds();
          const targetDamageMultiplier = isCharmed && this.monsters.includes(plant)
            ? this.incomingMonsterDamageMultiplier(plant)
            : 1;
          const damage = Math.max(0, Math.round(event.damage * attackMultiplier * stageDamageMultiplier * targetDamageMultiplier));
          plant.hp = applyHitPointsDamage(plant.hp, damage).hp;
          const targetPoint = this.effectPoint(plant.view);
          this.playEffects(this.effectIdsForMonster(monster), "hit", targetPoint, { facing: isCharmed ? 1 : -1 });
          if (event.effects?.length) this.playEffects(event.effects, "hit", targetPoint);
          if (isCharmed && this.monsters.includes(plant)) {
            this.playEffects(this.effectIdsForMonster(plant), "damaged", targetPoint);
            this.flashMonsterOnHit(plant, "charmed");
            this.emitMonsterEvent(plant, "hurt", { attacker: monster, damage });
            if (plant.hp <= 0) this.damageMonsterIfNeeded(plant);
          } else {
            if (plant.hp > 0) this.playAtlasCharacterAudio(plant.studioPlant, "hurt", plant);
            this.playEffects(this.effectIdsForPlantType(plant.type), "damaged", targetPoint);
            this.recordCombatEvent("monster_bite", {
              monsterId: monster.combatId, plantCol: plant.col, plantRow: plant.row, damage
            });
            this.flashEatenPlant(plant);
            if (plant.hp <= 0) this.destroyPlant(plant);
          }
        }
      }
    }

    const dt = Math.max(0, Number(deltaMs) || 0) / 1000;
    let jumpOffset = 0;
    const jumpProfile = monster.combatProfile || {};
    const singleImageProfile = monster.studioMonster?.singleImageProfile;
    const isAttacking = state.phase === "attacking";
    const jumpEnabled = !isCharmed && !isAttacking && !statusModifiers.stunned && statusModifiers.speedMultiplier > 0 &&
      isSingleImageMonsterJumpEnabled(singleImageProfile);
    const jumpRandomRanges = resolveSingleImageMonsterJumpRandomRanges(jumpProfile);
    const jumpWillStart = jumpEnabled && !monster.isJumping && monster.jumpCooldown - deltaMs <= 0;
    const jumpWillLand = jumpEnabled && monster.isJumping && monster.jumpElapsed + deltaMs >= monster.jumpDuration;
    const jump = resolveSingleImageMonsterJumpStep({
      isJumping: monster.isJumping, cooldownMs: monster.jumpCooldown,
      elapsedMs: monster.jumpElapsed, durationMs: monster.jumpDuration,
      deltaMs: Math.max(0, Number(deltaMs) || 0),
      speedMultiplier: Math.max(1, Number(jumpProfile.jumpSpeedMultiplier) || 1),
      visualHeight: 34, visualScale: monster.view.scaleY,
      nextDurationMs: jumpWillStart ? this.simulationRandom.nextInt(jumpRandomRanges.durationMinMs, jumpRandomRanges.durationMaxMs) : null,
      nextCooldownMs: jumpWillLand ? this.simulationRandom.nextInt(jumpRandomRanges.cooldownMinMs, jumpRandomRanges.cooldownMaxMs) : null,
      enabled: jumpEnabled
    });
    monster.isJumping = jump.isJumping;
    monster.jumpCooldown = jump.cooldownMs;
    monster.jumpElapsed = jump.elapsedMs;
    monster.jumpDuration = jump.durationMs;
    jumpOffset = jump.jumpOffset;
    if (jump.jumpStarted) {
      this.recordStudioMonsterTestScenario(monster, "jump");
      monster.testArenaJumpRequested = false;
      this.applySquashStretch(monster.monster01Sprite?.active ? monster.monster01Sprite : monster.view, {
        preX: 0.82, preY: 1.2, impactX: 0.94, impactY: 1.08, durationMs: 180
      });
    }
    if (jump.jumpLanded) {
      this.recordStudioMonsterTestScenario(monster, "land");
      this.emitMonsterEvent(monster, "land");
      this.applySquashStretch(monster.monster01Sprite?.active ? monster.monster01Sprite : monster.view, {
        preX: 0.9, preY: 1.12, impactX: 1.2, impactY: 0.72, durationMs: 165
      });
      this.createFootstepDust(monster.x, monster.y + 6, monster.view.scaleY * 0.9, this.fxKitAssetForTarget({ view: monster.view }), monster.view);
    }

    if (result.movement === "advance" && statusModifiers.speedMultiplier > 0 && !statusModifiers.stunned) {
      const movementStep = resolveMonsterLaneStep({
        localX: isCharmed ? -monster.localX : monster.localX,
        speed: Math.max(0, monster.speed * statusModifiers.speedMultiplier * jump.movementMultiplier *
          Math.max(1, Math.min(10, Number(profile.movement?.speedLevel) || 1))),
        deltaSeconds: dt
      });
      const proposedLocalX = isCharmed ? -movementStep.localX : movementStep.localX;
      let moveLocal = Math.abs(proposedLocalX - monster.localX);
      if (target && Number.isFinite(distance)) {
        if (isCharmed) {
          const maxRange = Math.max(0, ...runtimeProfile.attacks
            .filter((attack) => attack.enabled !== false)
            .map((attack) => Number(attack.maxRange) || 0));
          if (state.phase === "attacking" && profile.movement.stopWhenAttacking === false) {
            moveLocal = Math.min(moveLocal, Math.abs(target.localX - monster.localX));
          } else if (distance > maxRange) {
            moveLocal = Math.min(moveLocal, (distance - maxRange) / lanePixelStep);
          } else if (state.phase !== "attacking" && profile.movement.onAllOnCooldown === "advance") {
            moveLocal = Math.min(moveLocal, distance / lanePixelStep);
          } else {
            moveLocal = 0;
          }
        } else {
          const maxRange = Math.max(0, ...runtimeProfile.attacks
            .filter((attack) => attack.enabled !== false)
            .map((attack) => Number(attack.rangeStage) === 1 ? 0 : Number(attack.rangeStage) || 1));
          const targetColumn = resolveTargetColumn(target);
          const columnGap = Math.abs(attackerColumn - targetColumn);
          const localUnitsPerCell = this.gridWidth / COLUMNS;
          if (state.phase === "attacking" && profile.movement.stopWhenAttacking === false) {
            const targetLocalX = this.worldToLane(target).localX;
            moveLocal = Math.min(moveLocal, Math.abs(targetLocalX - monster.localX));
          } else if (distance > maxRange) {
            moveLocal = Math.min(moveLocal, Math.max(0, columnGap - maxRange) * localUnitsPerCell);
          } else if (state.phase !== "attacking" && profile.movement.onAllOnCooldown === "advance") {
            moveLocal = Math.min(moveLocal, Math.max(0, columnGap) * localUnitsPerCell);
          } else {
            moveLocal = 0;
          }
        }
      }
      this.updateMonsterMovementEvent(monster, moveLocal > 0);
      if (moveLocal > 0) {
        const previousLocalX = monster.localX;
        monster.localX = isCharmed
          ? Math.min(this.gridWidth / 2, monster.localX + moveLocal)
          // Keep the monster moving beyond the actual grid edge; the breach
          // check below fires only after its lane position crosses that line.
          : Math.max(this.homeLocalX - this.cellWidth * 0.7, monster.localX - moveLocal);
        const point = this.monsterLanePoint(monster.localX, monster.row);
        monster.x = point.x;
        monster.y = point.y;
        monster.view.setPosition(point.x, point.y + (statusModifiers.verticalOffset || 0));
        this.recordStudioMonsterTestScenario(monster, "walk");
        if (!isCharmed && monster.testArenaRunRequested &&
            monster.speed * statusModifiers.speedMultiplier >= Math.max(12, (Number(monster.combatProfile?.maxSpeed) || 30) * 0.6)) {
          this.recordStudioMonsterTestScenario(monster, "run");
          monster.testArenaRunRequested = false;
        }
        monster.replayMoveElapsedMs = (Number(monster.replayMoveElapsedMs) || 0) + Math.max(0, Number(deltaMs) || 0);
        const movementTick = Math.floor(this.combatClockMs);
        const targetCol = target && !isCharmed ? target.col : null;
        if (monster.replayMoveElapsedMs >= 500 || monster.replayLastBlockerCol !== targetCol) {
          this.recordCombatEvent("monster_moved", {
            monsterId: monster.combatId,
            distance: Math.abs(previousLocalX - monster.localX),
            deltaMs: Math.max(0, movementTick - (Number(monster.replayLastMovementTick) || 0)),
            blockerCol: targetCol,
            biteReach: target ? Math.min(1.5, distance / lanePixelStep) : 0
          });
          monster.replayMoveStartLocalX = monster.localX;
          monster.replayLastMovementTick = movementTick;
          monster.replayMoveElapsedMs = 0;
          monster.replayLastBlockerCol = targetCol;
        }
      }
    } else {
      this.updateMonsterMovementEvent(monster, false);
      if (monster.isJumping) {
        monster.isJumping = false;
        monster.jumpElapsed = 0;
        jumpOffset = 0;
      }
    }

    if (!isCharmed && !target && !monster.testArenaSuppressAttacks &&
        monster.localX <= this.homeLocalX) {
      this.endGame(false);
      return;
    }

    const position = this.monsterLanePoint(monster.localX, monster.row);
    monster.x = position.x;
    monster.y = position.y;
    monster.view.setPosition(position.x, position.y + (statusModifiers.verticalOffset || 0));
    if (monster.monster01Sprite?.active) monster.monster01Sprite.y = jumpOffset;
    this.ambientFx?.spawnFootstepDust(monster, position.x, position.y, deltaMs);
    monster.isEating = isAttacking;
    this.applyFxKitMonsterMotion(monster, deltaMs);
    const dustAsset = this.fxKitAssetForTarget({ view: monster.view });
    const authoredDustRate = Number(dustAsset?.fxProfile?.profile?.dust?.rate);
    const dustInterval = Number.isFinite(authoredDustRate) && authoredDustRate > 0
      ? Math.max(50, 1000 / authoredDustRate)
      : 155;
    monster.dustTimer = Number.isFinite(monster.dustTimer) ? monster.dustTimer : 0;
    monster.dustTimer -= dt * 1000;
    if (monster.dustTimer <= 0) {
      this.createFootstepDust(position.x - 9, position.y + 2, monster.view.scaleY, dustAsset, monster.view);
      monster.dustTimer = dustInterval;
    }

    const visualState = state.phase === "attacking" ? "attacking"
      : state.phase === "hurt" ? "hurt"
        : state.phase === "dead" ? "dead"
          : statusModifiers.stunned ? "idle"
            : result.movement === "advance" ? "walk" : "idle";
    if (visualState !== monster.unifiedLastVisualState) {
      if (visualState === "hurt") {
        if (!this.playUnifiedMonsterAtlasAnimation(monster, "HURT")) this.playMonster01Animation(monster, "monster-01-hit", true);
      } else if (visualState === "dead") {
        if (!this.playUnifiedMonsterAtlasAnimation(monster, "DEATH")) this.playMonster01Animation(monster, "monster-01-death", true);
      } else if (visualState === "walk") {
        const played = this.playStudioAnimationState(monster.view, monster.studioMonster, "monster", "walk") ||
          this.playStudioAnimationState(monster.view, monster.studioMonster, "monster", "move");
        if (!played) this.playMonster01Animation(monster, "monster-01-walk");
      } else if (visualState === "idle") {
        if (!this.playStudioAnimationState(monster.view, monster.studioMonster, "monster", "idle")) {
          this.playMonster01Animation(monster, "monster-01-idle");
        }
      }
      monster.unifiedLastVisualState = visualState;
    }
  }

  updateMonsters(dt, delta) {
    // A living monster 01 directly behind a fully frozen friend stops to chew the
    // ice. Each bite removes one freeze layer at the Snow Thrower's 3.6s rate.
    for (const monster of this.monsters) { monster.isEatingIce = false; monster.iceTargetId = null; }
    const iceEaters = new Map();
    for (const frozen of this.monsters) {
      if (!frozen.alive || frozen.freezeStage < 1) continue;
      const eater = this.monsters
        .filter((candidate) => candidate.alive && !candidate.charmed && !candidate.statusEffectModifiers?.stunned && candidate !== frozen &&
          candidate.freezeStage === 0 && candidate.row === frozen.row &&
          candidate.localX > frozen.localX &&
          candidate.localX - frozen.localX <= 92)
        .sort((a, b) => a.localX - b.localX)[0];
      if (eater) iceEaters.set(eater, frozen);
    }

    for (const [eater, frozen] of iceEaters) {
      eater.isEatingIce = true;
      eater.iceTargetId = frozen.combatId;
      eater.attackCooldown = 0;
      if (eater.monster01Sprite?.active || eater.studioRig) this.playMonster01Animation(eater, "monster-01-bite");
      frozen.iceBiteCooldownMs = (frozen.iceBiteCooldownMs ?? 0) - delta;
      if (frozen.iceBiteCooldownMs <= 0) {
        frozen.freezeStage = Math.max(0, frozen.freezeStage - 1);
        frozen.freezeFrameIndex = frozen.freezeStage > 0 ? (frozen.freezeRequiredHits <= 1 ? 8 : Math.round(((frozen.freezeStage - 1) / (frozen.freezeRequiredHits - 1)) * 8)) : 0;
        if (frozen.monster01Sprite?.active && frozen.frozenTextureKey) {
          frozen.monster01Sprite.setFrame(String(frozen.freezeFrameIndex));
        }
        frozen.iceBiteCooldownMs = 3600;
        if (frozen.freezeStage === 0) {
          this.restoreMonsterAfterFreeze(frozen);
          frozen.iceBiteCooldownMs = 0;
        } else {
          // Friend-assisted thawing replaces the normal 30s hold and slow melt.
          frozen.freezeFullHoldMs = 0;
          frozen.freezeRecoveryMs = 0;
        }
      }
    }

    for (const monster of this.monsters) {
      if (!monster.alive) continue;
      // Hold this creature's position and attack state for the brief impact
      // pause; all other actors and the shared battle clock keep progressing.
      let statusModifiers = this.updateMonsterStatusEffects(monster, delta);
      if (!monster.alive) continue;
      if (monster.view?.active) monster.view.setPosition(monster.x, monster.y + (statusModifiers.verticalOffset || 0));
      if (monster.hitStopTimer) continue;
      if (!iceEaters.has(monster)) {
        monster.isEatingIce = false;
        monster.iceTargetId = null;
      }
      if (monster.isEatingIce) continue;
      if (monster.freezeStage > 0) {
        const requiredFreezeHits = Math.max(1, Number(monster.freezeRequiredHits) || 5);
        const isBeingEaten = Array.from(iceEaters.values()).includes(monster);
        if (monster.freezeStage >= requiredFreezeHits && !isBeingEaten) {
          if (monster.freezeFullHoldMs > 0) {
            monster.freezeFullHoldMs = Math.max(0, monster.freezeFullHoldMs - delta);
            if (monster.freezeFullHoldMs === 0) monster.freezeRecoveryMs = monster.freezeRecoveryIntervalMs || 400;
          } else if (monster.freezeRecoveryMs > 0) {
            monster.freezeRecoveryMs -= delta;
            if (monster.freezeRecoveryMs <= 0) {
              monster.freezeFrameIndex = Math.max(0, (monster.freezeFrameIndex ?? 8) - Math.max(1, Math.round(8 / Math.max(1, requiredFreezeHits - 1))));
              if (monster.monster01Sprite?.active && monster.frozenTextureKey) monster.monster01Sprite.setFrame(String(monster.freezeFrameIndex));
              monster.freezeStage = monster.freezeFrameIndex > 0 ? Math.max(1, Math.round((monster.freezeFrameIndex / 8) * (requiredFreezeHits - 1)) + 1) : 0;
              if (monster.freezeStage > 0) monster.freezeRecoveryMs = monster.freezeRecoveryIntervalMs || 400;
              else {
                this.restoreMonsterAfterFreeze(monster);
                statusModifiers = this.updateMonsterStatusEffects(monster, 0) || statusModifiers;
              }
            }
          }
        }
        if (monster.freezeStage > 0 && monster.freezeStage < requiredFreezeHits) {
          if (!isBeingEaten && monster.freezeStageDecayMs > 0) {
            monster.freezeStageDecayMs = Math.max(0, monster.freezeStageDecayMs - delta);
            if (monster.freezeStageDecayMs === 0) {
              monster.freezeStage = 0;
              this.restoreMonsterAfterFreeze(monster);
              statusModifiers = this.updateMonsterStatusEffects(monster, 0) || statusModifiers;
            }
          }
          if (monster.freezeStage > 0) {
            const freezeSpeedByStage = [0.8, 0.6, 0.4, 0.2];
            const stageMultiplier = freezeSpeedByStage[Math.min(monster.freezeStage - 1, freezeSpeedByStage.length - 1)] || 0.2;
            statusModifiers.speedMultiplier *= stageMultiplier;
            statusModifiers.attackMultiplier *= stageMultiplier;
            monster.statusEffectModifiers = statusModifiers;
          }
        }
        if (monster.freezeStage >= requiredFreezeHits) continue;
      }
      monster.attackCooldown = advanceCooldown(monster.attackCooldown, delta * statusModifiers.attackMultiplier);
      if (monster.monster01Sprite && !this.gameOver) {
        monster.voiceCooldown -= delta;
        if (monster.voiceCooldown <= 0) {
          if (Math.random() < 0.42) this.playMonster01Voice(Math.random() < 0.58 ? "laugh" : "growl", 0.38);
          monster.voiceCooldown = PhaserMath.Between(6500, 12500);
        }
      }
      this.updateUnifiedCombatMonster(monster, delta, statusModifiers);
      if (this.gameOver) return;
    }
    this.monsters = this.monsters.filter((m) => m.alive);
  }

  freezeMonster(monster, options = {}) {
    const requiredHits = Math.max(1, Math.min(10, Math.floor(Number(options.requiredHits) || 5)));
    if (!monster?.alive || (monster.freezeStage || 0) >= requiredHits) return false;
    const wasAlreadyFrozen = (monster.freezeStage || 0) > 0;
    monster.freezeRequiredHits = requiredHits;
    monster.freezeStageDecayMs = Math.max(0, Number(options.decayMs ?? 5000) || 0);
    monster.freezeRecoveryIntervalMs = Math.max(100, Number(options.recoveryIntervalMs) || 400);
    monster.freezeStage = Math.min(requiredHits, (monster.freezeStage || 0) + 1);
    monster.isEating = false;
    if (monster.view?.active) this.tweens.killTweensOf(monster.view);
    const sprite = monster.monster01Sprite;
    if (monster.studioRig && !wasAlreadyFrozen) {
      const rig = monster.studioRig;
      monster.frozenAnimationKey = rig._activeClipId || "move";
      if (rig.profile.clips.some((clip) => clip.id === "frozen")) this.playStudioSkeletalRig(rig, "frozen");
      else this.stopStudioSkeletalRig(rig, true);
    }
    if (monster.studioCutoutRig && !wasAlreadyFrozen) {
      monster.frozenAnimationKey = "monster-01-walk";
    }
    if (sprite?.active) {
      if (!monster.frozenTextureKey && !monster.studioMonster) {
        const preferred = this.wave >= 4 ? "frozen-monster 01-level-2" : "frozen-monster 01-level-1";
        const fallback = preferred === "frozen-monster 01-level-2" ? "frozen-monster 01-level-1" : "frozen-monster 01-level-2";
        monster.frozenTextureKey = this.textures.exists(preferred) ? preferred : this.textures.exists(fallback) ? fallback : null;
        monster.frozenAnimationKey = sprite.anims.currentAnim?.key || (false ? "monster-01-run" : "monster-01-walk");
        monster.frozenSpriteSize = { width: sprite.displayWidth, height: sprite.displayHeight };
      }
      if (monster.studioMonster && !monster.frozenAnimationKey) {
        monster.frozenAnimationKey = "monster-01-idle";
        monster.frozenSpriteSize = { width: sprite.displayWidth, height: sprite.displayHeight };
      }
      if(monster.studioMonster?.singleImageProfile?.enabled&&monster.studioMonster.stateAnimationTextureKeys?.freeze){
        this.playStudioAnimationState(monster.view,monster.studioMonster,"monster","freeze");
        sprite.clearTint();
      }
      const hasCustomFreezeState = Boolean(monster.studioMonster?.stateAnimationTextureKeys?.freeze && this.textures.exists(monster.studioMonster.stateAnimationTextureKeys.freeze));
      if (!hasCustomFreezeState && (monster.freezeStage >= requiredHits || monster.frozenTextureKey) && typeof sprite.stop === "function") sprite.stop();
      if (monster.frozenTextureKey && typeof sprite.setFrame === "function") {
        sprite.setTexture(monster.frozenTextureKey);
        monster.freezeFrameIndex = requiredHits <= 1 ? 8 : Math.round(((monster.freezeStage - 1) / (requiredHits - 1)) * 8);
        sprite.setFrame(String(monster.freezeFrameIndex));
        sprite.setOrigin(0.5, 1);
        if (monster.frozenSpriteSize?.width > 0 && monster.frozenSpriteSize?.height > 0) sprite.setDisplaySize(monster.frozenSpriteSize.width, monster.frozenSpriteSize.height);
        sprite.clearTint();
      } else if (monster.studioMonster) {
        sprite.setTint(0x9feaff);
      }
    }
    if (monster.freezeStage >= requiredHits) {
      monster.freezeFullHoldMs = Math.max(0, Number(options.fullHoldMs ?? 30000) || 0);
      monster.freezeRecoveryMs = monster.freezeFullHoldMs > 0 ? 0 : monster.freezeRecoveryIntervalMs;
      if (monster.studioCutoutRig) monster.studioCutoutRig.play(0);
      this.setMessage("The monster is completely frozen. It will begin thawing in " + (monster.freezeFullHoldMs / 1000).toFixed(1) + " seconds.");
    } else {
      monster.freezeFullHoldMs = 0;
      monster.freezeRecoveryMs = 0;
      this.setMessage("FREEZE HIT! Freeze stage " + monster.freezeStage + " of " + requiredHits + ".");
    }
    return true;
  }

  restoreMonsterAfterFreeze(monster) {
    if (monster) monster.freezeStage = 0;
    const sprite = monster?.monster01Sprite;
    if (monster?.studioRig) {
      const rig = monster.studioRig;
      const restoreClip = rig.profile.clips.find((clip) => clip.id === monster.frozenAnimationKey)?.id
        || rig.profile.clips.find((clip) => clip.id === "move")?.id
        || resolveSkeletalIdleClip(rig.profile)?.id
        || rig.profile.clips[0]?.id;
      if (restoreClip) this.playStudioSkeletalRig(rig, restoreClip);
    }
    if (sprite?.active) {
      if(monster.studioMonster?.singleImageProfile?.enabled){
        monster.singleImageStatus=null;monster.singleImageStatusUntil=0;
        if(monster.studioMonster.textureKey&&this.textures.exists(monster.studioMonster.textureKey))sprite.setTexture(monster.studioMonster.textureKey);
        sprite.setData("studioAnimationState","");
        sprite.clearTint();
      }else{
        sprite.setTint(monster.tierTint ?? 0xffffff);
        sprite.setScale(monster.view?.scaleX || 1);
        sprite.setOrigin(0.5, 1);
        this.playMonster01Animation(monster, monster.frozenAnimationKey || (false ? "monster-01-run" : "monster-01-walk"), true);
      }
    }
    if (!monster.studioMonster?.singleImageProfile?.enabled && true && monster.view?.active) {
      this.tweens.add({
        targets: monster.view, angle: { from: -2.5, to: 2.5 },
        duration: monster.combatProfile.wobbleDurationMs, ease: "Sine.easeInOut",
        yoyo: true, repeat: -1
      });
    }
    monster.frozenAnimationKey = null;

    monster.frozenSpriteSize = null;
    monster.frozenTextureKey = null;
    monster.freezeFullHoldMs = 0;
    monster.freezeRecoveryMs = 0;
    monster.freezeStageDecayMs = 0;
    monster.freezeRequiredHits = 5;
    monster.freezeRecoveryIntervalMs = 400;
    monster.freezeFrameIndex = 0;
    monster.freezeRemainingMs = 0;
    if (monster?.alive && monster.activeStatusEffects) this.updateMonsterStatusEffects(monster, 0);
  }

  fireMonsterLoadoutProjectile(monster, target, authoredProjectile = null) {
    const asset = monster?.studioMonster;
    const projectileConfig = { ...(normalizeStudioMonsterProjectile(asset)||{}), ...(authoredProjectile || {}), ...(authoredProjectile?.settings || {}) };
    const attachment = asset?.fxProfile?.profile?.projectileAttachment || (asset?.projectile?.anchor ? asset.projectile : null);
    const fxTextureKey = asset?.fxLoadoutProjectileTextureKey;
    const managedTextureKey = asset?.projectileTextureKey;
    const authoredTextureKey = authoredProjectile?.key && this.textures.exists(authoredProjectile.key) ? authoredProjectile.key : null;
    const textureKey = authoredTextureKey || (managedTextureKey && this.textures.exists(managedTextureKey)
      ? managedTextureKey
      : fxTextureKey && this.textures.exists(fxTextureKey)
        ? fxTextureKey
        : null);
    if (!monster?.alive || !target?.alive || !textureKey) return false;

    const bounds = monster.view?.getBounds?.();
    const authoredSpawnPoint = authoredProjectile?.unifiedCombat === true ? authoredProjectile.spawnPoint : null;
    const launchPoint = Number.isFinite(Number(authoredSpawnPoint?.x)) && Number.isFinite(Number(authoredSpawnPoint?.y))
      ? { x: Number(authoredSpawnPoint.x), y: Number(authoredSpawnPoint.y) }
      : attachment?.anchor && bounds?.width > 0 && bounds?.height > 0
        ? {
            x: bounds.left + bounds.width * Math.max(0, Math.min(1, Number(attachment.anchor.x) || 0)),
            y: bounds.top + bounds.height * Math.max(0, Math.min(1, Number(attachment.anchor.y) || 0))
          }
        : { x: bounds?.left + (bounds?.width || 0) * 0.28 || monster.view.x, y: bounds?.centerY || monster.view.y };
    launchPoint.x += projectileConfig?.launchOffsetX || 0;
    launchPoint.y += projectileConfig?.launchOffsetY || 0;
    const targetBounds = target.view?.getBounds?.();
    const impactPoint = {
      x: (targetBounds?.centerX ?? target.view.x) + (projectileConfig?.targetOffsetX || 0),
      y: (targetBounds?.centerY ?? target.view.y) + (projectileConfig?.targetOffsetY || 0)
    };
    const projectile = asset?.combat?.projectile || {};
    const animationKey = "studio-monster-projectile-" + asset.id;
    const hasFrames = textureKey === managedTextureKey && Number(projectile.frameCount) > 1 && this.anims.exists(animationKey);
    const frame = this.textures.getFrame(textureKey, hasFrames ? 0 : undefined);
    const attachmentScale = Number(attachment?.scale) > 0 ? Number(attachment.scale) : 1;
    const combatSizeScale = Number.isFinite(Number(projectileConfig?.sizePercent)) ? Number(projectileConfig.sizePercent) / 100 : 1;
    const fxSizeScale = Number.isFinite(Number(projectileConfig?.projectileProfile?.projectile?.scale)) ? Number(projectileConfig.projectileProfile.projectile.scale) : 1;
    const scale = Math.max(0.25, Math.min(2.5, attachmentScale * combatSizeScale * fxSizeScale));
    const height = 28 * scale;
    const width = Math.max(12, Math.min(52, height * (frame?.realWidth && frame?.realHeight ? frame.realWidth / frame.realHeight : 1)));
    const sprite = this.add.sprite(launchPoint.x, launchPoint.y, textureKey, hasFrames ? 0 : undefined)
      .setDisplaySize(width, height)
      .setDepth(16 + launchPoint.y / 1000)
      .setFlipX(attachment?.flipX === true)
      .setVisible(!projectileConfig.projectileBaked);
    if (hasFrames && !projectileConfig.projectileBaked) sprite.play(animationKey);
    const effects = Array.isArray(attachment?.effects) ? attachment.effects.slice(0, 4) : Array.isArray(attachment?.projectileProfile?.effects) ? attachment.projectileProfile.effects.slice(0, 4) : Array.isArray(projectileConfig?.effects) ? projectileConfig.effects.slice(0, 4) : [];
    this.effectDirector?.playAssigned(effects, "fire", { x: launchPoint.x, y: launchPoint.y, view: monster.view });
    const combat = asset?.combat || {};
    const trajectory = {
      type: projectileConfig?.trajectoryType || combat.projectileTrajectoryType || "straight",
      height: (projectileConfig?.height ?? Number(combat.projectileHeight)) || 0,
      curveX: (projectileConfig?.curveX ?? Number(combat.projectileCurveX)) || 0,
      curveY: (projectileConfig?.curveY ?? Number(combat.projectileCurveY)) || 0,
      targetX: 0,
      targetY: 0,
      points: projectileConfig?.pathPoints || (Array.isArray(combat.projectilePathPoints) ? combat.projectilePathPoints : null)
    };
    const damageMultiplier = Number.isFinite(Number(authoredProjectile?.damageMultiplier))
      ? Number(authoredProjectile.damageMultiplier) : 1;
    const projectileDamage = authoredProjectile?.unifiedCombat === true && Number.isFinite(Number(authoredProjectile?.damage))
      ? Math.max(0, Number(authoredProjectile.damage))
      : monster.plantDamage * damageMultiplier;
    this.monsterProjectiles.push({
      view: sprite, target, targetPoint: impactPoint, x: launchPoint.x, y: launchPoint.y,
      startX: launchPoint.x, startY: launchPoint.y, endX: impactPoint.x, endY: impactPoint.y,
      targetOffsetX: Number(projectileConfig?.targetOffsetX) || 0,
      targetOffsetY: Number(projectileConfig?.targetOffsetY) || 0,
      trajectory, progress: 0,       speed: projectileConfig?.speed ?? monster.combatProfile?.projectileSpeed ?? 460,
      collisionRadius: projectileConfig?.collisionRadius || monster.combatProfile?.projectileCollisionRadius || 22,
      rotationMode: projectileConfig?.rotationMode || "auto",
      rotation: projectileConfig?.rotation || 0,
      rotationOffset: projectileConfig?.rotationOffset || 0,
      rotationKeyframes: projectileConfig?.rotationKeyframes,
      damage: projectileDamage,
      maxTargets: Math.max(1, Number(authoredProjectile?.maxTargets) || 1),
      pierce: Math.max(0, Number(authoredProjectile?.pierce) || 0),
      hitTargetIds: [],
      independent: authoredProjectile?.unifiedCombat === true,
      targetLaneX: this.worldToLane(target).localX, targetRow: target.row,
      effects, alive: true,
      monster, monsterId: monster.combatId, row: monster.row
    });
    this.recordCombatEvent("monster_projectile_fired", {
      monsterId: monster.combatId, plantCol: target.col, plantRow: target.row,
      damage: projectileDamage
    });
    this.recordStudioMonsterTestScenario(monster, "projectile");
    return true;
  }

  updateMonsterProjectiles(dt) {
    if (!this.monsterProjectiles?.length) return;
    for (const shot of this.monsterProjectiles) {
      if (!shot.alive) continue;
      const targetIsAlive = Boolean(shot.target?.alive && shot.target.view?.active);
      if (!targetIsAlive && !shot.independent) {
        shot.alive = false;
        shot.view?.destroy();
        continue;
      }
      const bounds = targetIsAlive ? shot.target.view.getBounds?.() : null;
      const targetX = (bounds?.centerX ?? (targetIsAlive ? shot.target.view.x : shot.endX)) + (Number(shot.targetOffsetX) || 0);
      const targetY = (bounds?.centerY ?? (targetIsAlive ? shot.target.view.y : shot.endY)) + (Number(shot.targetOffsetY) || 0);
      const endX = shot.endX = targetX;
      const endY = shot.endY = targetY;
      const travelDistance = Math.max(1, Math.hypot(endX - shot.startX, endY - shot.startY));
      const step = Math.max(0, Number(dt) || 0) * (Number.isFinite(Number(shot.speed)) ? Math.max(0, Number(shot.speed)) : 460);
      shot.progress = Math.min(1, (Number(shot.progress) || 0) + step / travelDistance);
      const point = getProjectileTrajectoryPoint({
        progress: shot.progress,
        startX: shot.startX,
        startY: shot.startY,
        endX,
        endY,
        trajectory: shot.trajectory
      });
      const collisionRadius = Math.max(4, Number(shot.collisionRadius) || 22);
      const pointDistanceToTarget = Math.hypot(point.x - endX, point.y - endY);
      if (shot.progress < 1 && pointDistanceToTarget <= collisionRadius) shot.progress = 1;
      if (shot.progress >= 1) {
        shot.x = point.x;
        shot.y = point.y;
        shot.view?.setPosition(point.x, point.y);
        if (targetIsAlive) {
          const impactedTarget = shot.target;
          impactedTarget.hp = applyHitPointsDamage(impactedTarget.hp, shot.damage).hp;
          if (impactedTarget.hp > 0) this.playAtlasCharacterAudio(impactedTarget.studioPlant, "hurt", impactedTarget);
          if (!shot.independent || shot.monster?.alive) this.emitMonsterEvent(shot.monster, "projectile-impact", { target: impactedTarget, point: { x: point.x, y: point.y } });
          this.effectDirector?.playAssigned(shot.effects, "hit", { x: point.x, y: point.y, view: impactedTarget.view });
          this.playEffects(this.effectIdsForPlantType(impactedTarget.type), "damaged", this.effectPoint(impactedTarget.view));
          this.recordCombatEvent("monster_projectile_hit", {
            monsterId: shot.monsterId, plantCol: impactedTarget.col, plantRow: impactedTarget.row,
            damage: shot.damage
          });
          shot.hitTargetIds.push(impactedTarget.combatId || impactedTarget.id || String(impactedTarget.col));
          if (impactedTarget.hp <= 0) this.destroyPlant(impactedTarget);
        }
        const nextTarget = shot.independent && shot.pierce > 0 && shot.hitTargetIds.length < shot.maxTargets
          ? this.plants.filter((plant) => plant?.alive && plant.view?.active && plant.row === shot.targetRow &&
              !shot.hitTargetIds.includes(plant.combatId || plant.id || String(plant.col)) &&
              this.worldToLane(plant).localX < shot.targetLaneX)
              .sort((left, right) => this.worldToLane(right).localX - this.worldToLane(left).localX)[0]
          : null;
        if (nextTarget) {
          const nextBounds = nextTarget.view.getBounds();
          shot.pierce -= 1;
          shot.target = nextTarget;
          shot.targetLaneX = this.worldToLane(nextTarget).localX;
          shot.targetRow = nextTarget.row;
          shot.startX = point.x;
          shot.startY = point.y;
          shot.endX = nextBounds.centerX + (Number(shot.targetOffsetX) || 0);
          shot.endY = nextBounds.centerY + (Number(shot.targetOffsetY) || 0);
          shot.progress = 0;
          continue;
        }
        shot.alive = false;
        shot.view?.destroy();
        continue;
      }
      shot.x = point.x;
      shot.y = point.y;
      shot.view?.setPosition(point.x, point.y);
      const authoredAngle = getProjectileTrajectoryAngle({
        mode: shot.rotationMode,
        progress: shot.progress,
        fixedAngle: shot.rotation,
        directionOffset: shot.rotationOffset,
        keyframes: shot.rotationKeyframes,
        trajectory: shot.trajectory,
        startX: shot.startX,
        startY: shot.startY,
        endX,
        endY
      });
      shot.view?.setRotation(authoredAngle * Math.PI / 180);
    }
    this.monsterProjectiles = this.monsterProjectiles.filter((shot) => shot.alive);
  }

  updateProjectiles(dt) {
    for (const shot of this.projectiles) {
      if (!shot.alive) continue;
      if (!shot.studioPlantId) {
        shot.alive = false;
        shot.view.destroy();
        continue;
      }

      shot.localX = resolveProjectileLaneStep({ localX: shot.localX, speed: shot.speed, deltaSeconds: dt });
      // Keep every Studio projectile in its plant's original lane and follow
      // the live target's authored impact anchor.
      if (shot.target && shot.target.alive && shot.target.row === shot.row &&
          Number.isFinite(shot.target.localX)) {
        shot.targetLocalX = Math.max(shot.startLocalX + 1, shot.target.localX);
      }

      shot.currentRow = shot.row;
      const lanePointAt = localX => this.lanePoint(localX, shot.row);
      const position = lanePointAt(shot.localX);
      const studioProgress = shot.studioPlantId
        ? PhaserMath.Clamp((shot.localX - shot.startLocalX) / Math.max(1, shot.targetLocalX - shot.startLocalX), 0, 1)
        : 0;
      const launchPoint = getProjectileLaunchPoint({ laneX: position.x, laneY: position.y, offsetX: shot.launchOffsetX, offsetY: shot.launchOffsetY });
      let projectileX = launchPoint.x;
      let projectileY = launchPoint.y;

      // Studio shots follow one world-space path: muzzle -> target lane anchor,
      // plus the authored offsets and a linear correction to the monster's
      // actual impact anchor. This is the same equation used by Studio preview.
      let studioImpactTarget = null;
      let studioPathStart = null;
      let studioPathEnd = null;
      let studioCorrection = { x: 0, y: 0 };
      const studioTrajectory = {
        type: shot.projectileTrajectoryType,
        height: shot.projectileHeight,
        curveX: shot.projectileCurveX,
        curveY: shot.projectileCurveY,
        targetX: shot.projectileTargetOffsetX,
        targetY: shot.projectileTargetOffsetY,
        points: shot.projectilePathPoints
      };
      if (shot.studioPlantId) {
        if (!shot.target?.alive || !shot.target.view?.active) {
          shot.alive = false;
          shot.view.destroy();
          continue;
        }
        const targetBounds = shot.target.view.getBounds();
        const authoredImpactAnchor = shot.target.studioMonster?.projectileImpactAnchor || DEFAULT_PROJECTILE_IMPACT_ANCHOR;
        const impactPoint = resolveProjectileImpactPoint({ x: targetBounds.x, y: targetBounds.y, width: targetBounds.width, height: targetBounds.height }, authoredImpactAnchor) || { x: targetBounds.centerX, y: targetBounds.top + Math.min(24, targetBounds.height * 0.2) };
        const targetLanePosition = lanePointAt(shot.targetLocalX);
        const startLanePosition = lanePointAt(shot.startLocalX);
        studioPathStart = getProjectileLaunchPoint({ laneX: startLanePosition.x, laneY: startLanePosition.y, offsetX: shot.launchOffsetX, offsetY: shot.launchOffsetY });
        studioPathEnd = getProjectileLaunchPoint({ laneX: targetLanePosition.x, laneY: targetLanePosition.y, offsetX: shot.launchOffsetX, offsetY: shot.launchOffsetY });
        const endOffset = getProjectileTrajectoryOffset({ ...studioTrajectory, progress: 1 });
        studioCorrection = {
          x: impactPoint.x - (studioPathEnd.x + endOffset.x),
          y: impactPoint.y - (studioPathEnd.y - endOffset.y)
        };
        const worldPoint = getProjectileTrajectoryPoint({
          progress: studioProgress,
          startX: studioPathStart.x,
          startY: studioPathStart.y,
          endX: studioPathEnd.x,
          endY: studioPathEnd.y,
          trajectory: studioTrajectory,
          correctionX: studioCorrection.x,
          correctionY: studioCorrection.y
        });
        projectileX = worldPoint.x;
        projectileY = worldPoint.y;
        studioImpactTarget = { x: impactPoint.x, y: impactPoint.y, progress: studioProgress };
      }
      const tangentAngle = getProjectileTrajectoryAngle({
        mode: shot.projectileRotationMode,
        progress: studioProgress,
        fixedAngle: shot.projectileRotation,
        directionOffset: shot.projectileRotationOffset,
        keyframes: shot.projectileRotationKeyframes,
        trajectory: studioTrajectory,
        startX: studioPathStart?.x ?? launchPoint.x,
        startY: studioPathStart?.y ?? launchPoint.y,
        endX: studioPathEnd?.x ?? (launchPoint.x + Math.max(1, shot.targetLocalX - shot.startLocalX)),
        endY: studioPathEnd?.y ?? launchPoint.y,
        correctionX: studioCorrection.x,
        correctionY: studioCorrection.y
      });
      const smoothing = Math.max(0, Math.min(100, shot.projectileRotationSmoothing ?? 35));
      const targetAngle = Phaser.Math.DegToRad(tangentAngle);
      const currentAngle = Number.isFinite(shot.view.rotation) ? shot.view.rotation : targetAngle;
      const angleDelta = Phaser.Math.Angle.Wrap(targetAngle - currentAngle);
      const blend = smoothing <= 0 ? 1 : 1 - Math.exp(-Math.max(0, dt) / (smoothing * 2));
      shot.view.setRotation(currentAngle + angleDelta * blend + (Number(shot.projectileSpin) || 0) * Math.max(0, dt) / 1000);

      let trailPositionY = projectileY;

      shot.view.setPosition(projectileX, projectileY);

      if (studioImpactTarget && studioImpactTarget.progress >= 1) {
        shot.view.setPosition(studioImpactTarget.x, studioImpactTarget.y);
        this.createProjectileImpact(studioImpactTarget.x, studioImpactTarget.y, shot.plantType, shot.projectileEffectColor);
        if (String(shot.plantType).includes("electric")) {
          const source = this.lanePoint(shot.startLocalX, shot.row);
          this.createElectricShockEffect(
            source.x + (shot.launchOffsetX || 0),
            source.y + (shot.launchOffsetY || 0),
            shot.target,
            "monster"
          );
        }
        this.playThornImpactSound();
        this.applyMonsterDamage(
          shot.target,
          shot.damage * this.incomingMonsterDamageMultiplier(shot.target),
          shot.plantType,
          shot.projectileEffects || [],
          shot.statusEffectSourcePoint || null
        );
        this.damageMonsterIfNeeded(shot.target);
        shot.alive = false;
        shot.view.destroy();
        continue;
      }

      shot.trailTimer -= dt * 1000;
      if (shot.trailTimer <= 0) {
        this.createProjectileTrail(projectileX - 5, trailPositionY, shot.plantType, shot.projectileEffectColor);
        shot.trailTimer = 48;
      }


    }
    this.projectiles = this.projectiles.filter((shot) => shot.alive);
  }

  incomingMonsterDamageMultiplier(monster, ignoreArmor = false) {
    // Bracing cuts a further 45% from incoming hits, but only while the
    // Monster 01 is stationary and actively biting a plant.
    return calculateStatusEffectDamage(
      1,
      monster?.incomingDamageMultiplier,
      getMonsterIncomingDamageMultiplier(),
      ignoreArmor === true
    );
  }

  createMonsterDefeatMotes(monster) {
    const bounds = monster?.view?.getBounds?.();
    if (!bounds) return;
    const x = bounds.centerX;
    const y = bounds.centerY;
    const depth = (monster.view.depth ?? 0) + 5;
    const colors = [0xb9e879, 0xe6d98a, 0xffd477, 0xf4efc0];
    const count = 8;

    // Gentle upward-drifting motes replace the fiery death explosion.
    for (let i = 0; i < count; i += 1) {
      const startX = x + (Math.random() - 0.5) * bounds.width * 0.48;
      const startY = y + (Math.random() - 0.5) * bounds.height * 0.28;
      const mote = this.add.circle(
        startX,
        startY,
        1.2 + Math.random() * 1.2,
        colors[i % colors.length],
        0.78
      );
      mote.setDepth(depth);
      this.tweens.add({
        targets: mote,
        x: startX + (Math.random() - 0.5) * 22,
        y: startY - 18 - Math.random() * 22,
        alpha: 0,
        scale: 0.25,
        duration: 480 + Math.random() * 220,
        delay: i * 24,
        ease: "Sine.easeOut",
        onComplete: () => mote.destroy()
      });
    }
  }

  applyMonsterHitStop(monster, durationMs = 80) {
    if (!monster || monster.freezeStage > 0) return;
    // Pause only the struck character: combat simulation, other characters and
    // projectiles continue normally. A white fill makes the first impact frame pop.
    if (monster.hitStopTimer) {
      monster.hitStopTimer.remove(false);
      monster.hitStopTimer = null;
    } else {
      const candidates = [
        monster.monster01Sprite,
        ...(monster.view?.list || []),
        ...(monster.studioRig?.root?.list || [])
      ];
      const targets = [...new Set(candidates)].filter((target) =>
        target?.active && (target.anims || typeof target.setTintFill === "function")
      );
      monster.hitStopRestore = targets.map((target) => {
        const wasPlaying = Boolean(target.anims?.isPlaying);
        if (wasPlaying) target.anims.pause();
        if (typeof target.setTintFill === "function") target.setTintFill(0xffffff);
        return { target, wasPlaying };
      });
    }
    if (monster.studioCutoutRig && monster.hitStopCutoutRestore == null) {
      monster.hitStopCutoutRestore = Number(monster.studioCutoutRig.rig?.timeScale);
      monster.studioCutoutRig.play(0);
    }
    monster.hitStopTimer = this.time.delayedCall(Math.max(16, durationMs), () => {
      for (const { target, wasPlaying } of monster.hitStopRestore || []) {
        if (!target?.active) continue;
        if (target === monster.monster01Sprite && Number.isFinite(monster.tierTint) && monster.tierTint !== 0xffffff) {
          target.setTint?.(monster.tierTint);
        } else {
          target.clearTint?.();
        }
        if (wasPlaying && monster.alive && target.anims?.isPaused) target.anims.resume();
      }
      monster.hitStopRestore = null;
      if (Number.isFinite(monster.hitStopCutoutRestore)) {
        const restoreScale = monster.hitStopCutoutRestore;
        if (monster.alive && monster.studioCutoutRig) monster.studioCutoutRig.play(restoreScale);
      }
      monster.hitStopCutoutRestore = null;
      monster.hitStopTimer = null;
    });
  }

  flashMonsterOnHit(monster, plantType = "") {
    if (!monster || !monster.alive || monster.freezeStage > 0) return;

    // Keep the monster artwork unchanged. A restrained projectile-colored
    // glow traces only its silhouette; recoil and squash are reduced by half.
    const sprite = monster.monster01Sprite;
    const hitColor = getProjectileVFXProfile(plantType)?.tint ?? 0x9bdc72;
    const reaction = getMonsterReactionProfile(monster.kind);
    if (sprite?.active || monster.studioRig?.root?.active) {
      monster.hitAnimUntil = this.time.now + reaction.hitDurationMs;
      this.playMonster01Animation(monster, (monster.studioRig || monster.studioCutoutRig) ? "monster-01-hit" : "monster-01-idle", true);
      // Pause after switching to the impact clip so the new first-hit pose,
      // not the previous idle frame, is what gets held for 80ms.
      this.applyMonsterHitStop(monster, 80);

      if (sprite?.active) {
        if (monster.hitGlowEffect && sprite.postFX?.remove) {
          sprite.postFX.remove(monster.hitGlowEffect);
          monster.hitGlowEffect = null;
        }
        if (sprite.postFX?.addGlow) {
          monster.hitGlowEffect = sprite.postFX.addGlow(hitColor, reaction.glowRadius, 0, false, 0.1, 12);
        }
        const baseX = Number.isFinite(monster.hitRecoilBaseX) ? monster.hitRecoilBaseX : sprite.x;
        monster.hitRecoilBaseX = baseX;
        sprite.x = baseX;
        this.applySquashStretch(sprite, {
          preX: 0.9,
          preY: 1.13,
          impactX: Math.max(1.08, reaction.squashX),
          impactY: Math.min(0.9, reaction.squashY),
          durationMs: Math.max(120, Math.round(reaction.hitDurationMs * 0.72))
        });
        this.tweens.add({
          targets: sprite,
          x: baseX + reaction.recoilPx,
          duration: Math.max(45, Math.round(reaction.hitDurationMs * 0.32)),
          ease: "Quad.easeOut",
          yoyo: true,
          onComplete: () => {
            if (sprite.active) sprite.x = baseX;
          }
        });
      }
    }

    if (monster.hitFlashTimer) monster.hitFlashTimer.remove(false);
    monster.hitFlashTimer = this.time.delayedCall(150, () => {
      if (sprite?.active) {
        if (monster.hitGlowEffect && sprite.postFX?.remove) {
          sprite.postFX.remove(monster.hitGlowEffect);
          monster.hitGlowEffect = null;
        }
        if (Number.isFinite(monster.hitRecoilBaseX)) sprite.x = monster.hitRecoilBaseX;
        // applySquashStretch restores the sprite to its captured authored scale.
      }
      monster.hitFlashTimer = null;
    });
  }

  createElectricShockEffect(sourceX, sourceY, target, targetKind = "monster") {
    const view = target?.view;
    if (!target?.alive || !view?.active || !Number.isFinite(sourceX) || !Number.isFinite(sourceY)) return false;

    const sprite = targetKind === "monster"
      ? (target.monster01Sprite?.active ? target.monster01Sprite : target.studioRig?.root?.list?.find((node) => node?.active && typeof node.setTintFill === "function"))
      : (view.list || []).find((node) => node?.active && typeof node.setTintFill === "function");
    const bounds = view.getBounds?.();
    const endX = bounds?.centerX ?? view.x;
    const endY = bounds ? bounds.top + Math.min(22, bounds.height * 0.18) : view.y - 24;
    const baseSpriteX = sprite?.x;
    const originalTint = targetKind === "monster" ? (target.tierTint ?? 0xffffff) : null;
    const lightning = this.add.graphics().setDepth(Math.max(24, (view.depth ?? 0) + 8));
    let pulse = 0;

    const drawBolt = () => {
      if (!lightning.active || !target.alive || !view.active) return;
      lightning.clear();
      const points = [{ x: sourceX, y: sourceY }];
      const segments = 5;
      for (let index = 1; index < segments; index += 1) {
        const t = index / segments;
        points.push({
          x: PhaserMath.Linear(sourceX, endX, t) + PhaserMath.Between(-13, 13),
          y: PhaserMath.Linear(sourceY, endY, t) + PhaserMath.Between(-11, 11)
        });
      }
      points.push({ x: endX, y: endY });
      lightning.lineStyle(8, 0x35cfff, 0.24);
      lightning.beginPath();
      lightning.moveTo(points[0].x, points[0].y);
      for (const point of points.slice(1)) lightning.lineTo(point.x, point.y);
      lightning.strokePath();
      lightning.lineStyle(3, 0xe9fcff, 0.98);
      lightning.beginPath();
      lightning.moveTo(points[0].x, points[0].y);
      for (const point of points.slice(1)) lightning.lineTo(point.x, point.y);
      lightning.strokePath();

      if (sprite?.active) {
        sprite.x = baseSpriteX + PhaserMath.Between(-4, 4);
        if (typeof sprite.setTintFill === "function") {
          if (pulse % 2 === 0) sprite.setTintFill(0xffffff);
          else sprite.setTint(0x35aaff);
        }
      }
      pulse += 1;
    };

    drawBolt();
    const shockTimer = this.time.addEvent({ delay: 48, repeat: 10, callback: drawBolt });
    this.applySquashStretch(sprite?.active ? sprite : view, {
      preX: 0.86, preY: 1.16, impactX: 1.24, impactY: 0.72, durationMs: 185
    });
    this.time.delayedCall(560, () => {
      shockTimer.remove(false);
      if (lightning.active) lightning.destroy();
      if (sprite?.active) {
        if (Number.isFinite(baseSpriteX)) sprite.x = baseSpriteX;
        if (targetKind === "monster" && originalTint !== 0xffffff) sprite.setTint?.(originalTint);
        else sprite.clearTint?.();
      }
      if (targetKind === "monster" && target.alive) this.playMonster01Voice("yelp", 0.72);
    });
    this.juiceCameraImpact({ heavy: false });
    return true;
  }

  applyMonsterDamage(monster, amount, plantType = "", additionalEffectIds = [], effectSourcePoint = null) {
    if (!monster || !monster.alive || amount <= 0) return;
    const attackedByPlant = arguments.length >= 3;
    if (monster.charmed && attackedByPlant) return;
    // الهراوة تستدعي هذه الدالة بلا نوع نبتة؛ لا تُفعَّل تأثيرات نبتة في تلك الحالة.
    const effectPoint = this.effectPoint(monster.view);
    if (effectPoint) {
      if(monster.studioMonster?.singleImageProfile?.enabled)monster.hitAnimUntil=Math.max(Number(monster.hitAnimUntil)||0,(Number(this.time?.now)||0)+260);
      this.playStudioAnimationState(monster.view, monster.studioMonster, "monster", "hit", { restart: true });
      if (attackedByPlant) {
        const incoming=[...new Set([...this.effectIdsForPlantType(plantType), ...(Array.isArray(additionalEffectIds)?additionalEffectIds:[])])];
        const statusEffectIds = incoming.filter((effectId) =>
          Boolean(resolveMonsterStatusEffect(monster.studioMonster?.monsterStatusEffects, effectId))
        );
        const ordinaryEffectIds = incoming.filter((effectId) =>
          !resolveMonsterStatusEffect(monster.studioMonster?.monsterStatusEffects, effectId)
        );
        this.playEffects(ordinaryEffectIds, "hit", effectPoint);
        this.playMonsterStatusEffectVisuals(monster, statusEffectIds, effectPoint, effectSourcePoint);
        this.applyMonsterStatusEffects(monster, incoming);
        if (!monster.alive) return;
      }
      this.playEffects(this.effectIdsForMonster(monster), "damaged", effectPoint, { facing: -1 });
    }
    monster.hp = applyHitPointsDamage(monster.hp, amount).hp;
    if (monster.hp > 0) monster.unifiedIncomingHit = true;
    const authoredHurt = this.emitMonsterEvent(monster, "hurt");
    if (!authoredHurt.hasSound) this.playMonsterHitSound();
    if (amount >= Math.max(1, Number(monster.maxHp) || 1) * 0.25) {
      this.emitMonsterEvent(monster, "hurt-heavy");
    }
    if (monster.monster01Sprite) this.playMonster01Voice("yelp", 0.82);
    this.flashMonsterOnHit(monster, plantType);
    if ((false || false) && monster.hp <= monster.maxHp * 0.3) {
      this.vfxManager?.play("dizzy-stars", monster.x, monster.y - 58, {
        tint: 0xffdf62, count: 3, durationMs: 680, endScale: 1.2, rotationDegrees: 260, shape: "star"
      });
    }
    if (false || false) {
      this.juiceCameraImpact({ heavy: false });
    }
    this.damageMonsterIfNeeded(monster);
  }

  damageMonsterIfNeeded(monster) {
    if (monster.hp > 0 || !monster.alive) return;
    monster.alive = false;
    const profile = monster.studioMonster.unifiedCombatProfile;
    const state = monster.unifiedCombatState || (monster.unifiedCombatState = createUnifiedCombatState());
    advanceUnifiedCombat(state, {
      profile, deltaMs: 1, attackerAlive: false, target: null, distance: Infinity,
      hurtDurationMs: 0
    });
    monster.pvzStatusFx?.destroy?.();
    monster.pvzStatusFx = null;
    monster.activeStatusEffects = {};
    monster.statusEffectModifiers = { speedMultiplier: 1, attackMultiplier: 1, scaleMultiplier: 1, pullStrength: 0, verticalOffset: 0, stunned: false, charmed: false };
    monster.charmed = false;
    if (Number.isFinite(monster.statusBaseScaleX) && monster.view?.active) {
      monster.view.setScale(monster.statusBaseScaleX, monster.statusBaseScaleY || monster.statusBaseScaleX);
    }
    monster.statusBaseScaleX = null;
    monster.statusBaseScaleY = null;
    monster.statusEffectVisualState = "";
    const statusView = monster.view;
    const statusTimer = statusView?.getData?.("studioStatusRestoreTimer");
    if (statusTimer?.remove) statusTimer.remove(false);
    const statusOverlay = statusView?.getData?.("studioStatusOverlay");
    if (statusOverlay?.active) statusOverlay.destroy();
    const statusBaseSprite = statusView?.getData?.("studioStatusBaseSprite");
    const statusRigRoot = statusView?.getData?.("studioStatusRigRoot");
    if (statusBaseSprite?.active) statusBaseSprite.setVisible(true);
    if (statusRigRoot?.active) statusRigRoot.setVisible(true);
    if (statusView?.active) {
      for (const key of ["studioStatusBaseSprite", "studioStatusRigRoot", "studioStatusOverlay", "studioStatusStateId", "studioStatusPriority", "studioStatusUntil", "studioStatusRestoreTimer"]) statusView.setData(key, null);
    }
    if (monster.hitFlashTimer) {
      monster.hitFlashTimer.remove(false);
      monster.hitFlashTimer = null;
    }
    this.createMonsterDefeatBurst(monster.x, monster.y, monster.view && monster.view.scaleY);
    this.createMonsterDefeatMotes(monster);
    this.createFootstepDust(monster.x, monster.y + 18, (monster.view?.scaleY || 1) * 1.25, this.fxKitAssetForTarget({ view: monster.view }), monster.view);
    this.vfxManager?.play("dust-puff", monster.x, monster.y + 12, {
      tint: 0xd9c7a5, count: 7, durationMs: 320, endScale: 1.7
    });
    if (false || false) {
      this.juiceCameraImpact({ heavy: false });
    }
    // Cancel delayed attack/status actions before scheduling the death timeline.
    // The death event itself remains intact and can still run its authored delays.
    this.monsterEvents?.cancelPending(monster);
    if (!this.emitMonsterEvent(monster, "death").hasSound) this.playMonsterDefeatSound();
    const hasStudioDeathAnimation = this.playStudioAnimationState(monster.view, monster.studioMonster, "monster", "death");
    this.playEffects(this.effectIdsForMonster(monster), "death", this.effectPoint(monster.view), { facing: -1 });
    if (monster.monster01Sprite) this.playMonster01Voice("yelp", 0.88);
    // Keep an authored Studio death sheet visible until its one-shot animation
    // completes. The previous fixed 430ms fade could cut off longer death clips.
    // Currency is intentionally not granted by client-side combat outcomes.
    if (monster.view && monster.view.active) {
      this.tweens.killTweensOf(monster.view);
      const deathAnimationKey = "studio-monster-" + monster.studioMonster?.id + "-state-death";
      const atlasDeathAnimationKey = "studio-monster-" + monster.studioMonster?.id + "-death";
      const atlasDeathDurationMs = getAtlasFrameDurationsMs(
        monster.studioMonster?.atlasAnimations?.death,
        monster.studioMonster?.atlasFrameConfig?.fps
      ).reduce((total, duration) => total + duration, 0);
      const deathSprite = hasStudioDeathAnimation
        ? monster.view.list?.find((child) => child?.active && [deathAnimationKey, atlasDeathAnimationKey].includes(child.anims?.currentAnim?.key))
        : null;
      const hasOneShotStudioDeath = deathSprite?.anims?.currentAnim?.repeat === 0;
      const fadeAndDestroy = (duration = 180, delay = 0) => {
        if (!monster.view?.active) return;
        this.tweens.add({
          targets: monster.view,
          alpha: 0,
          angle: monster.view.angle + (monster.row % 2 === 0 ? 18 : -18),
          y: monster.view.y + 18,
          scale: (monster.view.scaleX || 1) * 0.82,
          duration,
          delay,
          ease: "Cubic.easeIn",
          onComplete: () => {
            if (monster.view && monster.view.active) monster.view.destroy(true);
          }
        });
      };
      if (hasOneShotStudioDeath) {
        let finished = false;
        const finishDeath = () => {
          if (finished) return;
          finished = true;
          if (deathSprite?.active) deathSprite.off("animationcomplete", finishDeath);
          fadeAndDestroy();
        };
        deathSprite.once("animationcomplete", finishDeath);
        // A corrupt or interrupted animation must never leave a corpse forever.
        this.time.delayedCall(Math.max(2200, atlasDeathDurationMs + 500), finishDeath);
      } else if (monster.studioMonster?.singleImageProfile?.enabled) {
        // Single-image monsters never fall back to the legacy Monster 01 death sheet.
        fadeAndDestroy(hasStudioDeathAnimation ? 760 : 430, hasStudioDeathAnimation ? 120 : 0);
      } else if ((monster.monster01Sprite && monster.monster01Sprite.active) || monster.studioRig?.root?.active) {
        this.playMonster01Animation(monster, "monster-01-death", true);
        fadeAndDestroy(760, 120);
      } else {
        fadeAndDestroy(430);
      }
    }
    this.totalDefeatedMonsters += 1;
    this.waveDefeatedMonsters += 1;
  }

  uprootPlant(plant) {
    if (!plant || !plant.alive || this.gameOver) return;
    const uproot = resolvePlantUproot({ energy: this.energy, plant });
    if (!uproot.ok) return;
    this.recordCombatEvent("plant_uprooted", { type: plant.type, col: plant.col, row: plant.row });
    plant.alive = false;
    plant.view.destroy();
    // Only manual uprooting refunds energy; destroyed plants do not.
    this.energy = uproot.energy;
    // Uprooting is performed while the farmer is standing still. Do not
    // switch to an action sprite sheet or alter his locomotion animation.
    this.playUprootSound();
    this.setMessage("Plant uprooted. Its full energy cost was refunded; choose any empty soil cell to replant.");
    this.updateEmergencyMode();
    this.refreshHud();
  }

  applyPlantHitStop(plant, durationMs = 80) {
    if (!plant?.alive || !plant.view?.active) return;
    this.playStudioAnimationState(plant.view, plant.studioPlant, "plant", "hit", { restart: true });
    if (plant.hitStopTimer) {
      plant.hitStopTimer.remove(false);
      plant.hitStopTimer = null;
    } else {
      // Walk nested containers too: Studio rigs may put animated sprites
      // one level below the plant's root container.
      const targets = [];
      const visit = (node) => {
        if (!node?.active) return;
        if (node.anims || typeof node.setTintFill === "function") targets.push(node);
        for (const child of node.list || []) visit(child);
      };
      visit(plant.view);
      plant.hitStopRestore = [...new Set(targets)].map((target) => {
        const wasPlaying = Boolean(target.anims?.isPlaying);
        if (wasPlaying) target.anims.pause();
        target.setTintFill?.(0xffffff);
        return { target, wasPlaying };
      });
      if (!targets.some((target) => typeof target.setTintFill === "function")) {
        plant.view.setAlpha(0.72);
        plant.hitStopRootFlash = true;
      }
    }
    plant.hitStopTimer = this.time.delayedCall(Math.max(16, durationMs), () => {
      for (const { target, wasPlaying } of plant.hitStopRestore || []) {
        if (!target?.active) continue;
        target.clearTint?.();
        if (wasPlaying && plant.alive && target.anims?.isPaused) target.anims.resume();
      }
      if (plant.hitStopRootFlash && plant.view?.active) plant.view.setAlpha(1);
      plant.hitStopRootFlash = false;
      plant.hitStopRestore = null;
      plant.hitStopTimer = null;
    });
  }

  flashEatenPlant(plant) {
    if (!plant?.alive || !plant.view?.active) return;
    // White impact flash + 80ms local hitstop first; the warm-red bite pulse
    // follows it so the two signals never overwrite one another.
    this.applyPlantHitStop(plant, 80);
    const artwork = (plant.view.list || []).filter((child) => child?.active);
    const squashTarget = artwork.find((child) => typeof child.setScale === "function") || plant.view;
    this.time.delayedCall(100, () => {
      if (plant.alive && squashTarget?.active) {
        this.applySquashStretch(squashTarget, { preX: 0.88, preY: 1.14, impactX: 1.18, impactY: 0.76, durationMs: 175 });
      }
    });
    this.time.delayedCall(80, () => {
      if (!plant.alive || !plant.view?.active) return;
      let tinted = false;
      for (const child of artwork) {
        if (!child?.active) continue;
        if (typeof child.setTint === "function") {
          tinted = true;
          child.setTint(0xff7777);
          this.tweens.killTweensOf(child);
          this.tweens.add({
            targets: child,
            alpha: 0.58,
            duration: 90,
            yoyo: true,
            onComplete: () => {
              if (child.active) {
                child.clearTint?.();
                child.setAlpha(1);
              }
            }
          });
        }
      }
      if (!tinted) {
        this.tweens.killTweensOf(plant.view);
        this.tweens.add({
          targets: plant.view,
          alpha: 0.62,
          duration: 90,
          yoyo: true,
          onComplete: () => {
            if (plant.view?.active) plant.view.setAlpha(1);
          }
        });
      }
    });
  }

  destroyPlant(plant) {
    if (!plant.alive) return;
    this.playAtlasCharacterAudio(plant.studioPlant, "death", plant);
    this.playEffects(this.effectIdsForPlantType(plant.type), "death", this.effectPoint(plant.view));
    const hasDeathAnimation = this.playStudioAnimationState(plant.view, plant.studioPlant, "plant", "death");
    plant.alive = false;
    let deathCleanupComplete = false;
    const finishDestroy = () => {
      if (deathCleanupComplete) return;
      deathCleanupComplete = true;
      if (plant.view?.active) plant.view.destroy();
      if (plant.energyCounter?.active) plant.energyCounter.destroy();
    };
    const deathSprite = hasDeathAnimation
      ? plant.view?.list?.find((child) => child?.active && child.getData?.("studioAnimationState") === "death")
      : null;
    if (deathSprite?.anims?.currentAnim) {
      const animation = deathSprite.anims.currentAnim;
      if (animation.repeat === 0) {
        deathSprite.once("animationcomplete", finishDestroy);
        this.time.delayedCall(1800, finishDestroy);
      } else {
        // Death is registered as a one-shot; this is a defensive fallback for
        // older cached animations that were created before that rule existed.
        this.time.delayedCall(Math.max(450, Number(animation.duration) || 0), finishDestroy);
      }
    } else if (deathSprite) {
      // A one-frame death pose has no Phaser animation event, but must remain
      // visible long enough to read before the entity is removed.
      this.time.delayedCall(450, finishDestroy);
    } else finishDestroy();
    this.setMessage((plant.studioPlant?.name || plant.studioPlant?.nameAr || "A plant") + " has been destroyed!");
    this.updateEmergencyMode();
  }

  livingPlantCount() { return this.plants.filter((p) => p.alive && (p.studioPlant?.combat?.mode === "blocker" || p.studioPlant?.combat?.blocksMonsters === true)).length; }

  updateEmergencyMode() {
    const active = this.hasPlantedDefender && this.livingPlantCount() === 0;
    if (active && !this.emergencyMode) {
      this.emergencyMode = true;
      this.setMessage("EMERGENCY! Your last defensive plant has fallen. Move close and press SPACE to swing the club.");
    } else if (!active && this.emergencyMode) {
      this.emergencyMode = false;
      this.setMessage("A defensive plant is back in place. The farmer stops fighting and returns to defense.");
    }
  }

  clubAttack() {
    if (!this.emergencyMode || this.livingPlantCount() > 0) return;
    const target = selectFarmerMeleeTarget({
      monsters: this.monsters,
      row: this.nearestLane(this.caveman.y),
      farmerX: this.caveman.x,
      reach: PHASE_ONE_FARMER.clubReachPx,
      attackerHalfWidth: this.caveman.getBounds().width * 0.5,
      targetHalfWidth: (monster) => (monster.view?.getBounds?.().width || 0) * 0.5
    });
    this.playFarmerAction("farmer-attack");
    this.tweens.add({ targets: this.caveman, angle: this.facing * 22, duration: 100, yoyo: true });
    if (target) {
      this.applyMonsterDamage(
        target, PHASE_ONE_FARMER.clubDamage * this.incomingMonsterDamageMultiplier(target)
      );
      this.setMessage("Club hit!");
    }
    else this.setMessage("No monster is close enough for the club.");
  }

  nearestLane(y) {
    const local = this.boardCoordinates(this.caveman.x, y);
    return PhaserMath.Clamp(Math.floor(local.v * LANES), 0, LANES - 1);
  }

  checkWaveProgress() {
    // An empty or not-yet-loaded roster is not a cleared wave. In particular,
    // isWaveComplete(0, 0, 0) is true and would otherwise show instant victory.
    if (this.gameOver || !Number.isFinite(this.waveSize) || this.waveSize <= 0) return;
    const groups = this.getStageWaveEntries(this.wave);
    const everyGroupScheduled = groups.every((entry, index) =>
      (this.stageWaveGroupProgress?.[index]?.spawned || 0) >= Math.max(1, Number(entry.count) || 1)
    );
    if (!everyGroupScheduled) return;
    if (!isWaveComplete(this.spawnedThisWave, this.waveSize, this.monsters.length)) return;
    const clearedWave = this.wave;
    if (isPhaseOneVictory(this.wave, this.totalWaves, this.spawnedThisWave, this.waveSize, this.monsters.length)) {
      this.endGame(true);
      return;
    }

    const nextConfiguredWave = findNextConfiguredMonsterWave(this.stageMonsterEntries, this.wave + 1, this.totalWaves);
    if (!nextConfiguredWave) {
      this.endGame(true);
      return;
    }
    this.wave = nextConfiguredWave;
    this.spawnedThisWave = 0;
    this.waveDefeatedMonsters = 0;
    this.waveSize = this.getStageWaveSize(this.wave);
    this.stageWaveElapsedMs = 0;
    this.stageWaveGroupProgress = this.getStageWaveEntries(this.wave).map(() => ({ spawned: 0 }));
    this.waveIntermissionMs = PHASE_ONE_TIMING.waveIntermissionMs;
    this.setMessage(
      "Wave " + clearedWave + " cleared. Prepare for wave " + this.wave +
      ": " + this.waveSize + " monsters in " + Math.ceil(PHASE_ONE_TIMING.waveIntermissionMs / 1000) + " seconds."
    );
    this.showWaveAnnouncement(this.wave);
    if (this.stageNumber === 1 && this.wave === this.totalWaves) this.ambientFx?.escalateFinalWave();
  }

  playVictoryMusic() {
    this.playSfx("sfx-victory", this.effectsVolume * 0.82);
  }

  playDefeatMusic() {
    this.playSfx("sfx-defeat", this.effectsVolume * 0.82);
  }

  restartBattleRun() {
    if (this.restartRequested) return;
    this.restartRequested = true;
    requestBattleRetry(() => {
      this.restartRequested = false;
      this.scene.restart();
    });
  }

  endGame(won) {
    if (this.gameOver) return;
    won = Boolean(won);
    this.gameOver = true;
    // Collectibles are no longer usable after a terminal result; remove their
    // expiry timers and idle tweens instead of leaving disabled pickups visible.
    for (const token of this.energyPickups) {
      if (token.expiryTimer) token.expiryTimer.remove(false);
      this.tweens.killTweensOf(token);
      if (token.active) token.destroy();
    }
    this.energyPickups = [];
    this.plantingTarget = null;
    this.returnTarget = null;
    this.farmerPlanting = false;
    const locale = typeof window !== "undefined" ? window.localStorage.getItem("farmVsMonsters.language") || "ar" : "ar";
    this.setMessage(won ? "VICTORY! The farm is safe." : "GAME OVER — The monsters reached the final line.");
    // A local victory is a playtest result, not proof for currency or campaign unlocks.
    this.add.rectangle(560, 340, 1120, 680, 0x10170f, 0.72).setDepth(60);
    if (won) {
      this.stopBackgroundMusic();

      // Match the approved battlefield glassmorphism: layered translucent
      // farm greens, soft mint highlights, and restrained golden celebration.
      this.add.rectangle(560, 350, 806, 536, 0x123d29, 0.30)
        .setStrokeStyle(1, 0xeaffeb, 0.30).setDepth(61);
      this.add.rectangle(560, 350, 790, 520, 0x286b43, 0.80)
        .setStrokeStyle(1.5, 0xf2fff1, 0.76).setDepth(61);
      this.add.rectangle(560, 350, 770, 500, 0x79c98c, 0.16)
        .setStrokeStyle(1, 0xffffff, 0.34).setDepth(61);
      this.add.rectangle(560, 350, 748, 478, 0xb6edbc, 0.10)
        .setStrokeStyle(1, 0xd7f8d9, 0.24).setDepth(61);
      this.add.rectangle(560, 96, 690, 5, 0xd7f8d9, 0.46).setDepth(62);

      // Small gold and mint accents keep the celebration warm without
      // introducing the unrelated purple/blue palette.
      const celebration = [
        [205, 150, 0xffdf75], [915, 150, 0xffdf75], [245, 520, 0xffdf75],
        [875, 520, 0xffdf75], [310, 225, 0x9fe0a2], [810, 225, 0x9fe0a2],
        [390, 125, 0xffdf75], [730, 125, 0xffdf75]
      ];
      celebration.forEach(([x, y, color], index) => {
        const star = this.add.star(x, y, 5, 5, 12, color, 0.92).setDepth(63);
        this.tweens.add({
          targets: star, angle: 180, scale: { from: 0.72, to: 1.12 },
          alpha: { from: 0.45, to: 0.95 }, duration: 1250 + index * 80,
          ease: "Sine.easeInOut", yoyo: true, repeat: -1
        });
      });
      if (this.textures.exists("phase-one-emblem")) {
        this.add.image(560, 155, "phase-one-emblem").setDisplaySize(142, 86).setDepth(62);
      }
      if (this.textures.exists("phase-one-princess-rescued")) {
        this.add.image(850, 246, "phase-one-princess-rescued")
          .setDisplaySize(76, 112).setDepth(63);
      }
      this.add.text(560, 275, translate("VICTORY!", locale), {
        fontFamily: "Arial", fontSize: "48px", color: "#ffffff", fontStyle: "bold",
        stroke: "#17442d", strokeThickness: 5
      }).setOrigin(0.5).setDepth(64);
      this.add.text(560, 322, locale === "ar"
        ? "اكتملت المرحلة " + this.stageNumber + " · المزرعة بأمان"
        : "STAGE " + this.stageNumber + " COMPLETE · THE FARM IS SAFE", {
        fontFamily: "Arial", fontSize: locale === "ar" ? "17px" : "15px",
        color: "#f2fff1", fontStyle: "bold", stroke: "#17442d", strokeThickness: 3
      }).setOrigin(0.5).setDepth(64);

      const elapsedSeconds = Math.floor(this.elapsedBattleMs / 1000);
      const minutes = Math.floor(elapsedSeconds / 60);
      const seconds = String(elapsedSeconds % 60).padStart(2, "0");
      this.add.rectangle(560, 355, 390, 34, 0x17442d, 0.44)
        .setStrokeStyle(1, 0xd7f8d9, 0.52).setDepth(63);
      this.add.text(560, 355, locale === "ar"
        ? "إنجاز تجريبي · التقدم والمكافآت غير محفوظة"
        : "LOCAL PLAYTEST · PROGRESS AND REWARDS NOT SAVED", {
        fontFamily: "Arial", fontSize: locale === "ar" ? "15px" : "14px",
        color: "#fff4c2", fontStyle: "bold", stroke: "#17442d", strokeThickness: 2
      }).setOrigin(0.5).setDepth(64);

      const summaryStats = locale === "ar"
        ? [
            ["الموجات المكتملة", this.totalWaves + " / " + this.totalWaves],
            ["الوحوش المهزومة", this.totalDefeatedMonsters + " / " + this.totalSpawnedMonsters],
            ["النباتات المزروعة", String(this.totalPlantsPlanted)],
            ["الوقت", minutes + ":" + seconds],
            ["الطاقة المجموعة", String(this.energyCollected)],
            ["الطاقة المتبقية", String(this.energy)],
            ["العملات", String(this.coins)]
          ]
        : [
            ["WAVES CLEARED", this.totalWaves + " / " + this.totalWaves],
            ["MONSTERS DEFEATED", this.totalDefeatedMonsters + " / " + this.totalSpawnedMonsters],
            ["PLANTS GROWN", String(this.totalPlantsPlanted)],
            ["TIME", minutes + ":" + seconds],
            ["ENERGY COLLECTED", String(this.energyCollected)],
            ["ENERGY REMAINING", String(this.energy)],
            ["COINS", String(this.coins)]
          ];
      const statColors = [0x286b43, 0x347e50, 0x3e8758, 0x4c9562];
      summaryStats.forEach(([label, value], index) => {
        const column = index % 2;
        const row = Math.floor(index / 2);
        const x = column === 0 ? 390 : 730;
        const y = 397 + row * 42;
        this.add.rectangle(x, y, 326, 34, statColors[index % statColors.length], 0.48)
          .setStrokeStyle(1, 0xeaffeb, 0.52).setDepth(63);
        this.add.rectangle(x, y - 14, 304, 1, 0xd7f8d9, 0.20).setDepth(64);
        this.add.text(x, y, label + "  ·  " + value, {
          fontFamily: "Arial", fontSize: locale === "ar" ? "13px" : "14px",
          color: "#f2fff1", fontStyle: "bold", align: "center",
          stroke: "#17442d", strokeThickness: 2,
          wordWrap: { width: 306, useAdvancedWrap: true }
        }).setOrigin(0.5).setDepth(64);
      });
      this.createGameOverButton(445, 575, "PLAY AGAIN", 0x347e50, () => this.restartBattleRun());
      this.createGameOverButton(675, 575, "CAMPAIGN MAP", 0x8caa57, () => {
        if (typeof window !== "undefined") window.location.assign("/stages");
      });
      this.playVictoryMusic();
      return;
    }
    this.stopBackgroundMusic();

    // Defeat shares the layered farm-green glass panel used by victory,
    // with restrained amber accents to communicate the setback.
    this.add.rectangle(560, 350, 806, 536, 0x123d29, 0.34)
      .setStrokeStyle(1, 0xffe6d6, 0.32).setDepth(61);
    this.add.rectangle(560, 350, 790, 520, 0x214f38, 0.84)
      .setStrokeStyle(1.5, 0xf2fff1, 0.72).setDepth(61);
    this.add.rectangle(560, 350, 770, 500, 0x79c98c, 0.12)
      .setStrokeStyle(1, 0xffffff, 0.28).setDepth(61);
    this.add.rectangle(560, 350, 748, 478, 0xb6edbc, 0.08)
      .setStrokeStyle(1, 0xd7f8d9, 0.20).setDepth(61);
    this.add.rectangle(560, 96, 690, 5, 0xffc28b, 0.56).setDepth(62);

    const warningAccents = [
      [205, 150, 0xffb477], [915, 150, 0xffb477],
      [245, 520, 0xe9d18a], [875, 520, 0xe9d18a],
      [315, 185, 0x9fe0a2], [805, 185, 0x9fe0a2]
    ];
    warningAccents.forEach(([x, y, color]) => {
      this.add.star(x, y, 5, 4, 10, color, 0.82).setDepth(63);
    });

    const title = this.add.text(560, 218, translate("FARM LOST", locale), {
      fontFamily: "Arial", fontSize: locale === "ar" ? "52px" : "58px",
      color: "#fff8ef", fontStyle: "bold", stroke: "#713e2c", strokeThickness: 7,
      shadow: { offsetX: 0, offsetY: 4, color: "#102b1d", blur: 10, fill: true }
    }).setOrigin(0.5).setScale(0.18).setDepth(64);
    this.tweens.add({
      targets: title, scale: 1.06, duration: 460,
      ease: "Back.easeOut", yoyo: true, repeat: 1, hold: 100,
      onComplete: () => title.setScale(1.06)
    });

    this.add.text(560, 270, locale === "ar"
      ? "وصلت الوحوش إلى خط المزرعة الأخير"
      : "THE MONSTERS REACHED THE FARM", {
      fontFamily: "Arial", fontSize: locale === "ar" ? "20px" : "19px",
      color: "#f2fff1", fontStyle: "bold", stroke: "#17442d", strokeThickness: 3
    }).setOrigin(0.5).setDepth(64);

    const elapsedSeconds = Math.floor(this.elapsedBattleMs / 1000);
    const minutes = Math.floor(elapsedSeconds / 60);
    const seconds = String(elapsedSeconds % 60).padStart(2, "0");
    const reachedWave = Math.min(this.wave, this.totalWaves);
    this.add.rectangle(560, 314, 390, 34, 0x713e2c, 0.42)
      .setStrokeStyle(1, 0xffd5b5, 0.54).setDepth(63);
    this.add.text(560, 314, locale === "ar"
      ? "نهاية المحاولة · وصلت إلى الموجة " + reachedWave + " من " + this.totalWaves
      : "RUN ENDED · WAVE " + reachedWave + " OF " + this.totalWaves, {
      fontFamily: "Arial", fontSize: locale === "ar" ? "15px" : "14px",
      color: "#fff0d9", fontStyle: "bold", stroke: "#4b3427", strokeThickness: 2
    }).setOrigin(0.5).setDepth(64);

    const defeatStats = locale === "ar"
      ? [
          ["الوحوش المهزومة", String(this.totalDefeatedMonsters)],
          ["النباتات المزروعة", String(this.totalPlantsPlanted)],
          ["الطاقة المجموعة", String(this.energyCollected)],
          ["العملات", String(this.coins)],
          ["مدة الصمود", minutes + ":" + seconds],
          ["الموجة", reachedWave + " / " + this.totalWaves]
        ]
      : [
          ["MONSTERS DEFEATED", String(this.totalDefeatedMonsters)],
          ["PLANTS GROWN", String(this.totalPlantsPlanted)],
          ["ENERGY COLLECTED", String(this.energyCollected)],
          ["COINS", String(this.coins)],
          ["TIME SURVIVED", minutes + ":" + seconds],
          ["WAVE REACHED", reachedWave + " / " + this.totalWaves]
        ];
    const defeatCardColors = [0x286b43, 0x347e50, 0x3e8758];
    defeatStats.forEach(([label, value], index) => {
      const column = index % 2;
      const row = Math.floor(index / 2);
      const x = column === 0 ? 390 : 730;
      const y = 372 + row * 43;
      this.add.rectangle(x, y, 326, 35, defeatCardColors[index % defeatCardColors.length], 0.48)
        .setStrokeStyle(1, 0xeaffeb, 0.48).setDepth(63);
      this.add.text(x, y, label + "  ·  " + value, {
        fontFamily: "Arial", fontSize: locale === "ar" ? "13px" : "14px",
        color: "#f2fff1", fontStyle: "bold", align: "center",
        stroke: "#17442d", strokeThickness: 2,
        wordWrap: { width: 306, useAdvancedWrap: true }
      }).setOrigin(0.5).setDepth(64);
    });

    this.createGameOverButton(445, 535, "RETRY", 0x347e50, () => this.restartBattleRun());
    this.createGameOverButton(675, 535, "HOME", 0x8caa57, () => {
      if (typeof window !== "undefined") window.location.assign("/");
    });
    this.playDefeatMusic();
  }

  createGameOverButton(x, y, label, color, action) {
    const button = this.add.container(x, y).setDepth(63);
    const glow = this.add.rectangle(0, 1, 194, 62, 0xffffff, 0.10);
    const background = this.add.rectangle(0, 0, 190, 58, 0xb6edbc, 0.18)
      .setStrokeStyle(1, 0xeaffeb, 0.82)
      .setInteractive({ useHandCursor: true });
    const inset = this.add.rectangle(0, 0, 180, 48, color, 0.62).setStrokeStyle(1, 0xeaffeb, 0.68);
    const locale = typeof window !== "undefined" ? window.localStorage.getItem("farmVsMonsters.language") || "ar" : "ar";
    const text = this.add.text(0, 0, translate(label, locale), {
      fontFamily: "Arial", fontSize: "16px", color: "#ffffff", fontStyle: "bold",
      stroke: "#17442d", strokeThickness: 3
    }).setOrigin(0.5);
    button.add([glow, background, inset, text]);
    background.on("pointerover", () => { background.setScale(1.05).setFillStyle(0x9fe0a2, 0.34); inset.setAlpha(0.82); });
    background.on("pointerout", () => { background.setScale(1).setFillStyle(0xb6edbc, 0.18); inset.setAlpha(0.62); });
    background.on("pointerdown", action);
    return button;
  }

  setMessage(message) {
    this.lastMessage = message;
    const locale = typeof window !== "undefined" ? window.localStorage.getItem("farmVsMonsters.language") || "ar" : "ar";
    this.messageText.setText(translate(message, locale));
  }

  refreshWaveProgressBar() {
    const graphics = this.waveProgressGraphics;
    if (!graphics?.active) return;
    const frame = this.waveProgressFrameBounds || { x: 560, y: 82, width: 620, height: 30 };
    const progressState = resolveWaveProgress({
      wave: this.wave,
      totalWaves: this.totalWaves,
      defeated: this.waveDefeatedMonsters,
      waveSize: this.waveSize
    });
    const totalWaves = progressState.totalWaves;
    const progress = progressState.progress;
    const inset = PhaserMath.Clamp(frame.height * 0.22, 3, 8);
    const trackX = frame.x - frame.width / 2 + inset;
    const trackY = frame.y - Math.max(7, frame.height * 0.22);
    const trackWidth = Math.max(20, frame.width - inset * 2);
    const trackHeight = PhaserMath.Clamp(frame.height * 0.42, 8, 15);
    const fillWidth = trackWidth * progress;
    graphics.clear();

    // Recessed green track, soft rim, and a brighter live fill are all vector
    // shapes so no raster bar needs to be generated for any stage.
    graphics.fillStyle(0x173b20, 0.94);
    graphics.fillRoundedRect(trackX, trackY, trackWidth, trackHeight, trackHeight / 2);
    graphics.lineStyle(2, 0x9bc96a, 0.95);
    graphics.strokeRoundedRect(trackX, trackY, trackWidth, trackHeight, trackHeight / 2);
    if (fillWidth > 0.5) {
      graphics.fillStyle(0x397d35, 1);
      graphics.fillRoundedRect(trackX + 1, trackY + 1, Math.max(1, fillWidth - 2), trackHeight - 2, (trackHeight - 2) / 2);
      graphics.fillStyle(0x9bd65b, 0.96);
      graphics.fillRoundedRect(trackX + 2, trackY + 2, Math.max(1, fillWidth - 4), Math.max(2, (trackHeight - 4) * 0.48), (trackHeight - 4) / 2);
    }
    for (let index = 1; index < totalWaves; index += 1) {
      const tickX = trackX + trackWidth * index / totalWaves;
      graphics.lineStyle(2, 0xd4e7a4, 0.82);
      graphics.lineBetween(tickX, trackY - 2, tickX, trackY + trackHeight + 2);
    }
    const markerX = PhaserMath.Clamp(trackX + trackWidth * progress, trackX, trackX + trackWidth);
    const markerTop = trackY - 9;
    graphics.fillStyle(0xb7e86c, 1);
    graphics.lineStyle(2, 0x244d24, 1);
    graphics.fillTriangle(markerX, markerTop, markerX - 7, markerTop - 9, markerX + 7, markerTop - 9);
    graphics.strokeTriangle(markerX, markerTop, markerX - 7, markerTop - 9, markerX + 7, markerTop - 9);
    graphics.fillStyle(0xf4f5c5, 1);
    graphics.fillCircle(markerX, trackY + trackHeight / 2, 2.5);
    this.waveProgressValue = progress;
  }

  refreshHud() {
    const locale = window.localStorage.getItem("farmVsMonsters.language") || "en";
    const labels = locale === "ar"
      ? ["العملات", "صحة المزرعة", "النباتات المزروعة", "الوحوش المهزومة"]
      : ["COINS", "FARM HEALTH", "PLANTS", "DEFEATED"];
    const values = [
      String(this.coins),
      this.houseHealth + "%",
      String(this.livingPlantCount()),
      this.totalDefeatedMonsters + "/" + this.totalConfiguredMonsters,
    ];
    if (this.energyValueText) this.energyValueText.setText(String(this.energy));
    if (this.hudLabelTexts) this.hudLabelTexts.forEach((text, index) => text.setText(labels[index]));
    if (this.hudValueTexts) this.hudValueTexts.forEach((text, index) => text.setText(values[index]));
    if (this.waveText) this.waveText.setText(Math.min(this.wave, this.totalWaves) + "/" + this.totalWaves);
    if (this.waveProgressLabel) {
      const defeated = Math.min(this.waveDefeatedMonsters || 0, this.waveSize);
      this.waveProgressLabel.setText(formatBattleWaveProgress(this.wave, defeated, this.waveSize, window.localStorage.getItem("farmVsMonsters.language") || "en"));
    }
    this.refreshWaveProgressBar();
    for (const [type, panel] of Object.entries(this.plantCardsByType || {})) {
      const remaining = this.getSeedPacketCooldownRemaining(type);
      const label = panel.getData("cooldownLabel");
      if (label?.active) {
        label.setVisible(remaining > 0);
        if (remaining > 0) label.setText(String(Math.ceil(remaining / 1000)));
      }
    }
  }
}

// Surface Phaser scene lifecycle exceptions in the React host instead of leaving
// users with a blank battlefield and no actionable error message.
const reportBattleSceneError = (phase, error) => {
  const message = error instanceof Error ? error.message : String(error || "Unknown Phaser scene error");
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("farm-battle-scene-error", {
      detail: { phase, message: message.slice(0, 240) }
    }));
  }
  console.error("[FarmVsMonsters] BattleScene " + phase + " failed:", error);
};

const originalBattleScenePreload = BattleScene.prototype.preload;
BattleScene.prototype.preload = function (...args) {
  try {
    this.load.on("loaderror", function (file) {
      const detail = { key: file && file.key ? file.key : "unknown", url: file && file.url ? file.url : "unknown" };
      console.warn("[FarmVsMonsters] Asset failed to load", detail);
      if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("farm-battle-asset-error", { detail: detail }));
    });
    return originalBattleScenePreload.apply(this, args);
  } catch (error) {
    reportBattleSceneError("preload", error);
    throw error;
  }
};

const originalBattleSceneCreate = BattleScene.prototype.create;
BattleScene.prototype.create = function (...args) {
  try {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("farm-battle-scene-start", { detail: { phase: "create" } }));
    }
    const result = originalBattleSceneCreate.apply(this, args);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("farm-battle-scene-ready", {
        detail: {
          stage: this.stageNumber || 1,
          farmerCreated: Boolean(this.caveman || this.cavemanContainer || this.farmer),
          monsterRosterCount: Array.isArray(this.stageMonsterEntries) ? this.stageMonsterEntries.length : 0,
          monsterRosterConfigured: Boolean(this.stageMonsterRosterConfigured)
        }
      }));
    }
    if (typeof window !== "undefined" && window.parent !== window &&
        new URLSearchParams(window.location.search).get("studioHudPreview") === "1") {
      window.parent.postMessage({
        type: "farm-studio-battle-scene-ready",
        stage: this.stageNumber || 1
      }, window.location.origin);
    }
    return result;
  } catch (error) {
    reportBattleSceneError("create", error);
    throw error;
  }
};

const originalBattleSceneUpdate = BattleScene.prototype.update;
BattleScene.prototype.update = function (...args) {
  try {
    return originalBattleSceneUpdate?.apply(this, args);
  } catch (error) {
    reportBattleSceneError("update", error);
    throw error;
  }
};
