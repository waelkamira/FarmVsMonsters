"use client";

import Link from "next/link";
import StudioAssetThumbnail from "../../../components/StudioAssetThumbnail.jsx";
import SpriteThumbnail from "../../../components/SpriteThumbnail.jsx";
import "./selection-screen.css";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, LanguageToggle } from "../../../LocaleProvider";
import { loadUnlockedPlantIds } from "../../../../game/rules/phaseOneRules.mjs";
import { MAX_SEED_PACKETS } from "../../../../game/rules/seedLoadout.mjs";
import { deriveStagePlantSelection } from "../../../../game/rules/stagePlantSelection.mjs";
import { getStageDifficultyRecipe } from "../../../../game/studio/stageDifficultyRecipes.mjs";
import { resolveStagePlantCombatProfile } from "../../../../game/studio/stagePlantScaling.mjs";
import { canonicalPlantId } from "../../../../game/studio/plantIdentity.mjs";
import { getPlayerSession, readLocalPlayerProgress, restoreOrInitializeCloudProgress } from "../../../../game/services/playerAccount.mjs";

const BUILTIN_MONSTER_ART = {
  "monster-1": {
    image: "/assets/monsters/monster-1-f6a634ee5961ae00bead443aea7ba9e6a4e0e16a5a929e89d24c304d38c32ecf.png",
    name: "Monster 01",
    nameAr: "الوحش 01"
  }
};

export default function StageOneSeedSelectionPage() {
  const { locale } = useLocale();
  const ar = locale === "ar";
  const router = useRouter();
  const [stageNumber, setStageNumber] = useState(1);
  const [unlockedIds, setUnlockedIds] = useState([]);
  const [selected, setSelected] = useState([]);
  const [plantCatalog, setPlantCatalog] = useState([]);
  const [stageMonsters, setStageMonsters] = useState([]);
  const [stagePlantsConfigured, setStagePlantsConfigured] = useState(false);
  const [stageSettingsReady, setStageSettingsReady] = useState(false);
  const [stageSettingsError, setStageSettingsError] = useState("");
  const [studioPlaytest, setStudioPlaytest] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    let active = true;
    // In the Studio iframe, the parent draft is authoritative. The published
    // layout fetch can finish later and must never overwrite a freshly uploaded
    // local template or the editor's in-progress region adjustments.
    let hasStudioPreviewLayout = false;
    const isStudioLayoutPreview = new URLSearchParams(window.location.search).get("studioLayoutPreview") === "1";
    const applyLayout = (layout) => {
      if (!layout || typeof layout !== "object") return;
      document.querySelectorAll("[data-studio-layout-region]").forEach(node => { node.style.transform = ""; node.style.transformOrigin = ""; node.style.display = ""; });
      for (const [id, values] of Object.entries(layout.regions || {})) {
        const node = document.querySelector('[data-studio-layout-region="' + id + '"]');
        if (!node || !values || typeof values !== "object") continue;
        node.style.display = values.visible === false ? "none" : "";
        const x = Number(values.x) || 0;
        const y = Number(values.y) || 0;
        const scaleX = Number(values.scaleX) > 0 ? Number(values.scaleX) : 1;
        const scaleY = Number(values.scaleY) > 0 ? Number(values.scaleY) : 1;
        node.style.transform = "translate(" + x + "vw," + y + "vh) scale(" + scaleX + "," + scaleY + ")";
        node.style.transformOrigin = "top left";
      }
      const backdrop = document.querySelector(".stage-loadout-backdrop-image");
      const templateImage = document.querySelector(".stage-loadout-template-image");
      if (backdrop) backdrop.src = backdrop.dataset.defaultSrc || "/assets/items/ui/background.jpeg";
      if (templateImage) {
        const hasTemplate = typeof layout.background === "string" && Boolean(layout.background);
        templateImage.src = hasTemplate ? layout.background : "";
        templateImage.style.display = hasTemplate ? "block" : "none";
        const template = layout.template && typeof layout.template === "object" ? layout.template : null;
        if (hasTemplate && template) {
          const x = Number(template.x) || 0, y = Number(template.y) || 0, width = Number(template.width) > 0 ? Number(template.width) : 100;
          templateImage.style.position = "absolute";
          templateImage.style.left = x + "%";
          templateImage.style.top = y + "%";
          templateImage.style.right = "auto";
          templateImage.style.bottom = "auto";
          templateImage.style.width = width + "%";
          templateImage.style.height = "auto";
          templateImage.style.maxWidth = "none";
          templateImage.style.objectFit = "contain";
          templateImage.style.objectPosition = "left top";
          templateImage.style.aspectRatio = (Number(layout.designWidth) > 0 ? Number(layout.designWidth) : 1600) + " / " + (Number(layout.designHeight) > 0 ? Number(layout.designHeight) : 900);
        } else {
          templateImage.style.position = "absolute"; templateImage.style.left = "0"; templateImage.style.top = "0"; templateImage.style.right = "0"; templateImage.style.bottom = "0";
          templateImage.style.width = "100%"; templateImage.style.height = "100%"; templateImage.style.maxWidth = ""; templateImage.style.objectFit = "cover"; templateImage.style.objectPosition = "center"; templateImage.style.aspectRatio = "";
        }
      }
    };
    const onLayoutMessage = (event) => {
      if (window.parent === window || new URLSearchParams(window.location.search).get("studioLayoutPreview") !== "1" || event.source !== window.parent || event.origin !== window.location.origin || event.data?.type !== "fvm-plant-selection-layout") return;
      hasStudioPreviewLayout = true;
      applyLayout(event.data.layout);
    };
    window.addEventListener("message", onLayoutMessage);
    fetch("/assets/ui/choose-plants/layout.json", { cache: "no-store" })
      .then(response => response.ok ? response.json() : null)
      .then(layout => {
        if (active && layout && !(isStudioLayoutPreview && hasStudioPreviewLayout)) applyLayout(layout);
      })
      .catch(() => {});
    if (window.parent !== window) window.parent.postMessage({ type: "fvm-plant-selection-layout-ready" }, window.location.origin);
    return () => { active = false; window.removeEventListener("message", onLayoutMessage); };
  }, []);
  const selectionState = useMemo(() => deriveStagePlantSelection({
    plants: plantCatalog,
    unlockedIds,
    selectedIds: selected,
    maxSelections: MAX_SEED_PACKETS
  }), [plantCatalog, unlockedIds, selected]);
  const selectedPlants = selectionState.selectedPlants;
  const selectedPlantIds = selectionState.selectedIds;
  const selectablePlantCount = selectionState.unlockedCount;
  const selectionLimit = selectionState.selectionLimit;
  const remainingPlants = selectionState.remainingPlants;

  useEffect(() => {
    let active = true;
    const requestedStage = Number(new URLSearchParams(window.location.search).get("stage"));
    const activeStage = Number.isInteger(requestedStage) ? Math.max(1, Math.min(100, requestedStage)) : 1;
    const readCatalog = async (url) => {
      try {
        const response = await fetch(url, { cache: "no-store", credentials: "same-origin" });
        if (!response.ok) return [];
        const data = await response.json();
        if (Array.isArray(data.plants)) return data.plants;
        return Array.isArray(data.assets)
          ? data.assets.filter(asset => asset?.type === "plant" && (asset.status === "testing" || asset.status === "draft"))
            .map(asset => ({ ...asset, path: asset.previewUrl || asset.path }))
          : [];
      } catch { return []; }
    };
    const readMonsterCatalog = async (url) => {
      try {
        const response = await fetch(url, { cache: "no-store", credentials: "same-origin" });
        if (!response.ok) return [];
        const data = await response.json();
        if (Array.isArray(data.monsters)) return data.monsters;
        return Array.isArray(data.assets)
          ? data.assets.filter(asset => asset?.type === "monster" && (asset.status === "testing" || asset.status === "draft"))
            .map(asset => ({ ...asset, path: asset.previewUrl || asset.path }))
          : [];
      } catch { return []; }
    };
    (async () => {
      try {
      const [published, testingCatalog, publishedMonsters, testingMonsters, stageSettings, studioSession, playerSession] = await Promise.all([
        readCatalog("/assets/studio-plant-catalog.json"),
        readCatalog("/api/studio/assets?catalog=testing"),
        readMonsterCatalog("/assets/studio-monster-catalog.json"),
        readMonsterCatalog("/api/studio/assets?catalog=testing"),
        fetch("/api/studio/stage-encounters", { cache: "no-store" }).then(async response => {
          if (!response.ok) {
            const data = await response.json().catch(() => ({}));
            throw new Error(data.error || "تعذر تحميل إعدادات المرحلة المنشورة.");
          }
          return response.json();
        }),
        fetch("/api/studio/session", { cache: "no-store" }).then(response => response.ok ? response.json() : null).catch(() => null),
        getPlayerSession().catch(() => null)
      ]);
      if (!active) return;
      setStageSettingsReady(true);
      setStageSettingsError("");
      const isStudioPlaytest = new URLSearchParams(window.location.search).get("studioPlaytest") === "1" && studioSession?.authenticated === true;
      setStageNumber(activeStage);
      setStudioPlaytest(isStudioPlaytest);
      // Draft assets are visible only inside an authenticated Studio playtest.
      const testing = isStudioPlaytest ? testingCatalog : testingCatalog.filter(plant => plant.status === "testing");
      const configuredStage = stageSettings?.stages?.[String(activeStage)];
      if (!isStudioPlaytest && configuredStage?.published !== true) {
        router.replace("/stages");
        return;
      }
      if (!isStudioPlaytest && activeStage > 1) {
        let unlockedStage = readLocalPlayerProgress().unlockedStage;
        if (playerSession?.user) {
          try {
            const progress = await restoreOrInitializeCloudProgress();
            unlockedStage = Number(progress?.progress?.unlockedStage) || 1;
          } catch {}
        }
        if (activeStage > unlockedStage) {
          router.replace("/stages");
          return;
        }
      }
      const plantRecipe = getStageDifficultyRecipe(activeStage).plant;
      const stagePlantSettings = new Map((configuredStage?.plants || []).filter(entry => entry.enabled !== false && entry.visible !== false).map(entry => [canonicalPlantId(entry.id), entry]));
      const studioPlants = [...published, ...testing].map((plant) => {
        const settings = { ...plantRecipe, ...(stagePlantSettings.get(canonicalPlantId(plant.id)) || {}) };
        const combat = resolveStagePlantCombatProfile(plant.combat, settings);
        return ({
        id: plant.id,
        name: plant.name || plant.id,
        ar: plant.nameAr || plant.name || plant.id,
        role: plant.combat?.mode === "projectile" ? "Projectile attacker"
          : plant.combat?.mode === "blocker" ? "Defensive blocker"
          : plant.combat?.mode === "energy" ? "Energy producer"
          : plant.combat?.mode === "contact" ? "Contact defender" : "Close-range attacker",
        roleAr: plant.combat?.mode === "projectile" ? "مهاجم بالمقذوفات"
          : plant.combat?.mode === "blocker" ? "حاجز دفاعي"
          : plant.combat?.mode === "energy" ? "منتج للطاقة"
          : plant.combat?.mode === "contact" ? "مدافع بضرر تلامسي" : "مهاجم قريب",
        cost: combat.energyCost ?? 60,
        combat,
        image: plant.path,
        atlasFormat: plant.atlasFormat,
        atlasFrames: plant.atlasFrames,
        spriteSheet: Boolean(plant.spriteSheet),
        rows: Number(plant.rows)||1,
        columns: Number(plant.columns)||1,
        frameCount: Number(plant.frameCount)||((Number(plant.rows)||1)*(Number(plant.columns)||1)),
        studio: true,
        testing: testing.some((candidate) => candidate.id === plant.id)
      });
      });
      const plantMap = new Map(studioPlants.map((plant) => [plant.id, plant]));
      const stageMonsterAssets = Array.isArray(stageSettings?.monsterAssets) ? stageSettings.monsterAssets : [];
      const mergedMonsterCatalog = new Map([...publishedMonsters, ...testingMonsters, ...stageMonsterAssets].map(monster => [String(monster.id || "").trim().toLowerCase(), monster]));
      const configuredMonsterEntries = (configuredStage?.monsters || []).filter(entry => entry.enabled !== false);
      const groupedStageMonsters = new Map();
      for (const entry of configuredMonsterEntries) {
        const existing = groupedStageMonsters.get(entry.id) || { id: entry.id, waves: new Set() };
        existing.waves.add(Number(entry.wave) || 1);
        groupedStageMonsters.set(entry.id, existing);
      }
      setStageMonsters([...groupedStageMonsters.values()].map(group => {
        const asset = mergedMonsterCatalog.get(String(group.id || "").trim().toLowerCase());
        const builtin = BUILTIN_MONSTER_ART[group.id];
        return {
          id: group.id,
          name: asset?.displayName || asset?.name || builtin?.name || (ar ? "الوحش " + group.id : "Monster " + group.id),
          nameAr: asset?.displayNameAr || asset?.nameAr || builtin?.nameAr || asset?.displayName || asset?.name || ("الوحش " + group.id),
          image: asset?.previewUrl || asset?.path || builtin?.image || "",
          atlasFormat: asset?.atlasFormat,
          atlasFrames: asset?.atlasFrames,
          spriteSheet: Boolean(asset?.spriteSheet),
          rows: Number(asset?.rows) || 1,
          columns: Number(asset?.columns) || 1,
          frameCount: Number(asset?.frameCount) || ((Number(asset?.rows) || 1) * (Number(asset?.columns) || 1)),
          waves: [...group.waves].sort((a, b) => a - b)
        };
      }));
          const stageRosterConfigured = true;
      const useStageRoster = stageRosterConfigured;
      setStagePlantsConfigured(useStageRoster);
      const visibleStageEntries = (configuredStage?.plants || []).filter(entry => entry.visible !== false && entry.enabled !== false);
      const nextPlants = useStageRoster
        ? [...plantMap.values()].filter(plant => visibleStageEntries.some(entry => entry.id === plant.id))
        : [...plantMap.values()];
      setPlantCatalog(nextPlants);
      let unlocked = [];
      try { unlocked = loadUnlockedPlantIds(window.localStorage); } catch { /* No built-in seed fallback: Studio owns the plant roster. */ }
      const stageUnlockedIds = useStageRoster
        ? visibleStageEntries.filter(entry => entry.unlocked !== false).map(entry => entry.id)
        : [];
      // A published stage's authored unlock flags override campaign progress for that stage only.
      // An authenticated Studio playtest can inspect every visible plant assigned to this stage, including locked entries.
      // Studio preview must use the same per-stage unlocked flags as the player release.
      // Preview grants no campaign-wide unlocks and does not silently unlock stage entries.
      const safeUnlocked = useStageRoster
        ? [...new Set(stageUnlockedIds)]
        : [...new Set(unlocked)];
      setUnlockedIds(safeUnlocked);
      try {
        const stageSelectionKey = "farmVsMonsters.selectedPlants.stage." + activeStage;
        const saved = isStudioPlaytest ? null : JSON.parse(window.localStorage.getItem(stageSelectionKey) || (activeStage === 1 ? window.localStorage.getItem("farmVsMonsters.selectedPlants") : "null"));
        const validSaved = Array.isArray(saved)
          ? saved.filter((id) => safeUnlocked.includes(id) && nextPlants.some((plant) => plant.id === id))
          : [];
        // A new loadout starts empty. Only an explicitly saved player selection is restored.
        setSelected([...new Set(validSaved)].slice(0, MAX_SEED_PACKETS));
      } catch {
        setSelected([]);
      }
      } catch (error) {
        if (active) setStageSettingsError(error?.message || "تعذر تحميل إعدادات المرحلة. أعد المحاولة قبل بدء المعركة.");
      }
    })();
    return () => { active = false; };
  }, []);

  function addPlant(plant) {
    if (plant.required && !studioPlaytest && !stagePlantsConfigured) return;
    if (!unlockedIds.includes(plant.id) || selectedPlantIds.includes(plant.id)) return;
    setNotice("");
    if (selectedPlantIds.length >= selectionLimit) {
      setNotice(ar ? `يمكنك تجهيز ${selectionLimit} نباتات متاحة فقط في هذه المرحلة.` : `This stage has only ${selectionLimit} available plant slots.`);
      return;
    }
    setSelected((current) => {
      const currentState = deriveStagePlantSelection({ plants: plantCatalog, unlockedIds, selectedIds: current, maxSelections: MAX_SEED_PACKETS });
      if (currentState.selectedIds.includes(plant.id) || currentState.selectedIds.length >= currentState.selectionLimit) return currentState.selectedIds;
      return [...currentState.selectedIds, plant.id];
    });
  }

  function removePlant(plant) {
    setNotice("");
    setSelected((current) => current.filter((id) => id !== plant.id));
  }

  function beginBattle() {
    if (selectedPlants.length < 1) {
      setNotice(ar ? "اختر نبتة واحدة على الأقل من النباتات المنشورة في Studio." : "Choose at least one plant published from Studio.");
      return;
    }
    if (studioPlaytest) {
      const selectedIds = selectedPlants.map((plant) => plant.id);
      router.push("/game?stage=" + stageNumber + "&studioPlaytest=1&studioStageSelection=" + encodeURIComponent(selectedIds.join(",")));
      return;
    }
    try {
      const savedSelection = JSON.stringify(selectedPlants.map((plant) => plant.id));
      window.localStorage.setItem("farmVsMonsters.selectedPlants.stage." + stageNumber, savedSelection);
      router.push("/game?stage=" + stageNumber);
    } catch {
      setNotice(ar ? "تعذر حفظ التشكيلة. تحقق من إعدادات التخزين في المتصفح." : "Could not save your loadout. Check browser storage settings.");
    }
  }

  return (
    <main
      className="stage-loadout-shell stage-loadout-reference"
      dir={ar ? "rtl" : "ltr"}
    >
      <div className="stage-loadout-backdrop" aria-hidden="true">
        <img className="stage-loadout-backdrop-image" src="/assets/items/ui/background.jpeg" data-default-src="/assets/items/ui/background.jpeg" alt="" />
        <div className="stage-loadout-backdrop-atmosphere" />
        <div className="battlefield-ground-glow" />
        <img className="stage-loadout-template-image" alt="" />
      </div>
      <header className="stage-loadout-topbar">
        <Link href="/stage/1" className="stage-loadout-back">{ar ? "← تفاصيل المرحلة" : "← Stage briefing"}</Link>
        <LanguageToggle />
      </header>
      <section className="stage-loadout-panel stage-loadout-panel-reference">
        <div className="stage-loadout-kicker">{ar ? `المرحلة ${stageNumber} · تجهيز الفريق` : `STAGE ${stageNumber} · BATTLE PREPARATION`}</div>
        <h1 data-studio-layout-region="title"><span>{ar ? "اختر نباتاتك!" : "Choose Your Plants!"}</span><small>{ar ? "CHOOSE YOUR PLANTS!" : "اختر نباتاتك!"}</small></h1>
        <p className="stage-loadout-intro">{ar
          ? "اختر النباتات التي تريد اصطحابها إلى ساحة المعركة."
          : "Choose the plants you want to take into battle."}</p>
        <div className="stage-loadout-status stage-loadout-status-accessible" aria-hidden="true">
          <span>{ar ? "في التشكيلة" : "IN LOADOUT"}</span>
          <strong dir="ltr">{selectedPlants.length} / {selectionLimit}</strong>
          <span dir="ltr">{selectedPlants.length} / {selectionLimit}</span>
        </div>

        <section className="stage-loadout-tray" data-studio-layout-region="selected" aria-label={ar ? "النباتات المختارة" : "Selected plants"}>
          <div className="stage-loadout-tray-heading">
            <strong>{ar ? "النباتات المختارة" : "SELECTED PLANTS"}</strong>
            <strong dir="ltr">{selectedPlants.length} / {selectionLimit}</strong>
          </div>
          <div className="stage-loadout-tray-slots" style={{ "--stage-loadout-slots": Math.max(1, selectionLimit) }}>
            {selectionLimit > 0 ? Array.from({ length: selectionLimit }, (_, index) => {
              const plant = selectedPlants[index];
              return plant ? (
                <article className="stage-loadout-tray-card has-plant" key={plant.id}>
                  <span className="stage-loadout-art stage-loadout-compact-art">
                    {plant.atlasFormat && Array.isArray(plant.atlasFrames) && plant.atlasFrames.length > 0
                      ? <StudioAssetThumbnail asset={plant} src={plant.image} alt="" decorative thumbnailFit="contain" viewportWidth={66} viewportHeight={78} thumbnailPadding={2} />
                      : <SpriteThumbnail src={plant.image} rows={plant.rows || 1} columns={plant.columns || 1} frameCount={plant.frameCount} alt="" decorative fit="contain" viewportWidth={66} viewportHeight={78} fitPadding={2} />}
                  </span>
                  <span className="stage-loadout-card-name">{ar ? plant.ar : plant.name}</span>
                  <span className="stage-loadout-card-cost stage-loadout-currency-counter" aria-label={ar ? `تكلفة النبات ${plant.cost} فطراً` : `Plant cost ${plant.cost} mushrooms`}><strong>{plant.cost}</strong></span>
                </article>
              ) : (
                <div className="stage-loadout-tray-card is-empty" key={"empty-" + index} aria-label={ar ? "خانة فارغة — أضف نبتة من المجموعة" : "Empty slot — add a plant from the collection"}>
                  <strong aria-hidden="true">＋</strong>
                  <small>{ar ? "أضف من المجموعة" : "ADD FROM COLLECTION"}</small>
                </div>
              );
            }) : <p className="stage-loadout-tray-none">{ar ? "لا توجد نباتات مفتوحة لهذه المرحلة." : "No plants are unlocked for this stage."}</p>}
          </div>
        </section>

        <div className="stage-loadout-workspace">
        <section className="stage-loadout-plant-panel stage-loadout-compact-panel" data-studio-layout-region="plants" dir={ar ? "rtl" : "ltr"}>
        <div className="stage-loadout-catalog-heading">
          <div><strong>{ar ? "مخزن النباتات" : "PLANT STORAGE"}</strong><span>{ar ? "اضغط على بطاقة النبات لإضافته إلى التشكيلة" : "Select a plant card to add it to your loadout"}</span><span className="stage-loadout-cost-legend"><b aria-hidden="true">🍄</b> {ar ? "تكلفة النبات بالفطر" : "Plant cost in mushrooms"}</span></div>
          <span>{selectablePlantCount} {ar ? "متاحة للاختيار" : "AVAILABLE TO ADD"}</span>
        </div>
        <div className="stage-loadout-grid stage-loadout-grid-reference stage-loadout-catalog-scroll">
          {plantCatalog.length === 0 && <p className="stage-loadout-empty">{!stageSettingsReady ? (ar ? "جارٍ تحميل النباتات…" : "Loading plants…") : plantCatalog.length === 0 ? (ar ? "لا توجد نباتات لهذه المرحلة." : "No plants are configured for this stage.") : (ar ? "أضفت جميع النباتات المتاحة إلى تشكيلتك." : "All available plants are already in your loadout.")}</p>}
          {plantCatalog.map((plant) => {
            const unlocked = unlockedIds.includes(plant.id);
            const isSelected = selectedPlantIds.includes(plant.id);
            return (
              <button
                type="button"
                key={plant.id}
                className={"stage-loadout-card" + (plant.required && !studioPlaytest ? " is-required" : "") + (!unlocked ? " is-locked" : "") + (isSelected ? " is-selected" : "") + (selectedPlants.length >= selectionLimit && unlocked && !isSelected ? " is-at-limit" : "")}
                onClick={() => isSelected ? removePlant(plant) : addPlant(plant)}
                disabled={!unlocked || (!isSelected && selectedPlants.length >= selectionLimit)}
                aria-label={ar ? (isSelected ? "إزالة " + plant.ar + " من التشكيلة" : "إضافة " + plant.ar + " إلى التشكيلة") : (isSelected ? "Remove " + plant.name + " from loadout" : "Add " + plant.name + " to loadout")}
                title={!unlocked ? (ar ? "مقفولة في هذه المرحلة" : "Locked in this stage") : isSelected ? (ar ? "إزالة من التشكيلة" : "Remove from loadout") : selectedPlants.length >= selectionLimit ? (ar ? "اكتمل عدد الخانات المتاحة" : "All available slots are filled") : (ar ? "إضافة إلى التشكيلة" : "Add to loadout")}
              >
                <span className="stage-loadout-check">{!unlocked ? "🔒" : isSelected ? "✓" : "+"}</span>
                <span
                  className={"stage-loadout-art stage-loadout-compact-art" + ((plant.spriteSheet) ? " is-sprite-sheet" : "")}
                  style={(plant.spriteSheet)
                    ? { aspectRatio: "1 / 1" }
                    : undefined}
                >
                  {plant.atlasFormat && Array.isArray(plant.atlasFrames) && plant.atlasFrames.length > 0
                    ? <StudioAssetThumbnail asset={plant} src={plant.image} alt="" className="stage-loadout-atlas-first-frame" decorative thumbnailFit="contain" viewportWidth={66} viewportHeight={78} thumbnailPadding={2} />
                    : <SpriteThumbnail src={plant.image} rows={plant.rows || 1} columns={plant.columns || 1} frameCount={plant.frameCount} alt="" className="stage-loadout-atlas-first-frame" decorative fit="contain" viewportWidth={66} viewportHeight={78} fitPadding={2} />}
                </span>
                <span className="stage-loadout-card-name">{ar ? plant.ar : plant.name}</span>
                <span className="stage-loadout-card-cost" aria-label={ar ? `تكلفة النبات ${plant.cost} فطراً` : `Plant cost ${plant.cost} mushrooms`}><strong>{plant.cost}</strong></span>
              </button>
            );
          })}
        </div>
        </section>


        <section className="stage-loadout-enemy-panel stage-loadout-compact-panel" data-studio-layout-region="monsters" dir={ar ? "rtl" : "ltr"} aria-label={ar ? "وحوش المرحلة" : "Stage monsters"}>
          <div className="stage-loadout-enemy-heading">
            <div>
              <strong>{ar ? "الوحوش في هذه المرحلة" : "STAGE ENEMIES"}</strong>
              <span>{ar ? "معاينة وحوش المرحلة — لا تدخل ضمن عداد النباتات" : "Preview only — monsters cannot be selected"}</span>
            </div>
            <span>{stageMonsters.length} {ar ? "نوع" : "TYPES"}</span>
          </div>
          <div className="stage-loadout-enemy-grid">
            {stageMonsters.length === 0
              ? <p className="stage-loadout-enemy-empty">{stageSettingsReady ? (ar ? "لم يتم تحديد وحوش لهذه المرحلة." : "No monsters are configured for this stage.") : (ar ? "جارٍ تحميل وحوش المرحلة…" : "Loading stage enemies…")}</p>
              : stageMonsters.map(monster => (
                <article className="stage-loadout-enemy-card" key={monster.id}>
                  <span className="stage-loadout-enemy-art stage-loadout-compact-art">
                    {monster.image
                      ? monster.atlasFormat && Array.isArray(monster.atlasFrames) && monster.atlasFrames.length > 0
                        ? <StudioAssetThumbnail asset={monster} src={monster.image} alt={ar ? monster.nameAr : monster.name} decorative thumbnailFit="contain" viewportWidth={66} viewportHeight={78} thumbnailPadding={2} />
                        : <SpriteThumbnail src={monster.image} rows={monster.rows || 1} columns={monster.columns || 1} frameCount={monster.frameCount} alt={ar ? monster.nameAr : monster.name} decorative fit="contain" viewportWidth={66} viewportHeight={78} fitPadding={2} />
                      : <span className="stage-loadout-enemy-missing" aria-hidden="true">?</span>}
                  </span>
                  <span className="stage-loadout-enemy-name">{ar ? monster.nameAr : monster.name}</span>
                  <span className="stage-loadout-enemy-waves-label">{ar ? `الموجات: ${monster.waves.join("، ")}` : `Waves: ${monster.waves.join(", ")}`}</span>
                </article>
              ))}
          </div>
        </section>
        </div>

        <div className="stage-loadout-loadout">
          <strong>{ar ? "تشكيلتك" : "YOUR LOADOUT"}</strong>
          <div>{selectedPlants.map((plant) => <span key={plant.id}>{ar ? plant.ar : plant.name}</span>)}</div>
        </div>

        {stageSettingsError && <p className="stage-loadout-notice" role="alert">{ar ? "تعذر تحميل إعدادات المرحلة من المصدر المعتمد: " : "Could not load the authoritative stage settings: "}{stageSettingsError}</p>}
        {notice && <p className="stage-loadout-notice" role="alert">{notice}</p>}
        <footer className="stage-loadout-actions stage-loadout-actions-reference" data-studio-layout-region="actions">
          <Link href="/stage/1" className="stage-loadout-secondary"><span aria-hidden="true">←</span>{ar ? "عودة" : "Back"}</Link>
          <button type="button" className="stage-loadout-start" onClick={beginBattle} disabled={!stageSettingsReady || Boolean(stageSettingsError) || plantCatalog.length === 0 || selectedPlants.length === 0}><span>{ar ? "ابدأ المعركة!" : "Start Battle!"}</span><span aria-hidden="true">⚔</span></button>
        </footer>
      </section>
    </main>
  );
}
