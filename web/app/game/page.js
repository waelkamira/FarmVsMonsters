"use client";

import { useSyncExternalStore, useState, useEffect } from "react";
import PhaserGame from "../../game/PhaserGame";
import { loadUnlockedPlantIds } from "../../game/rules/phaseOneRules.mjs";
import {
  createDefaultSeedLoadout,
  normalizeSeedLoadout,
  MAX_SEED_PACKETS,
  SEED_LOADOUT_STORAGE_KEY
} from "../../game/rules/seedLoadout.mjs";
import { useLocale } from "../LocaleProvider";
import SpriteThumbnail from "../components/SpriteThumbnail.jsx";
import StudioAssetThumbnail from "../components/StudioAssetThumbnail.jsx";
import { readStorageSnapshot, subscribeToBrowserStorage } from "../../game/hooks/browserStorage.mjs";
import { getStageDifficultyRecipe } from "../../game/studio/stageDifficultyRecipes.mjs";
import { resolveStagePlantCombatProfile } from "../../game/studio/stagePlantScaling.mjs";

const PLANT_PACKETS = [];
const LOADOUT_SERVER_SNAPSHOT = JSON.stringify({ ready: false, unlocked: [], selected: [] });

function subscribeToLocation(callback) {
  window.addEventListener("popstate", callback);
  return () => window.removeEventListener("popstate", callback);
}

function getLocationSearchSnapshot() {
  return window.location.search;
}

function normalizeStageSeedLoadout(selectedIds, unlockedIds) {
  const allowed = new Set(Array.isArray(unlockedIds) ? unlockedIds : []);
  return [...new Set((Array.isArray(selectedIds) ? selectedIds : []).filter((id) => allowed.has(id)))].slice(0, MAX_SEED_PACKETS);
}

function getLoadoutSnapshot() {
  if (new URLSearchParams(window.location.search).get("studioPlaytest") === "1") {
    return JSON.stringify({ ready: true, unlocked: [], selected: [] });
  }
  let unlocked = [];
  try {
    unlocked = loadUnlockedPlantIds(window.localStorage);
    const raw = readStorageSnapshot(SEED_LOADOUT_STORAGE_KEY, null);
    const saved = raw ? JSON.parse(raw) : null;
    const selected = Array.isArray(saved)
      ? normalizeSeedLoadout(saved, unlocked)
      : createDefaultSeedLoadout(unlocked);
    return JSON.stringify({ ready: true, unlocked, selected });
  } catch {
    return JSON.stringify({ ready: true, unlocked: [], selected: [] });
  }
}

export default function GamePage() {
  const { t, locale } = useLocale();
  const arabic = locale === "ar";
  const loadoutSnapshot = useSyncExternalStore(subscribeToBrowserStorage, getLoadoutSnapshot, () => LOADOUT_SERVER_SNAPSHOT);
  const locationSearch = useSyncExternalStore(subscribeToLocation, getLocationSearchSnapshot, () => "");
  const stageParam = new URLSearchParams(locationSearch).get("stage");
  const studioHudEditorPreviewRequested = new URLSearchParams(locationSearch).get("studioHudEditor") === "1";
  const isStagePlaytest = stageParam !== null && Number.isInteger(Number(stageParam)) && Number(stageParam) >= 1;
  const studioPlaytestRequested = new URLSearchParams(locationSearch).get("studioPlaytest") === "1";
  const studioTestParams = new URLSearchParams(locationSearch);
  const legacyMonsterTestId = studioTestParams.get("monsterId") || "";
  const studioTestType = studioTestParams.get("studioTestType") || (legacyMonsterTestId ? "monster" : "");
  const studioTestId = studioTestParams.get("studioTestId") || legacyMonsterTestId;
  const isStudioCharacterTestArena = ["plant", "monster"].includes(studioTestType) &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(studioTestId || "");
  const [studioSession, setStudioSession] = useState({ checked: false, authenticated: false });
  const [stageEncounter, setStageEncounter] = useState(null);
  const [stageEncounterReady, setStageEncounterReady] = useState(false);
  const [stageAssetRecords, setStageAssetRecords] = useState([]);

  useEffect(() => {
    let active = true;
    if (studioPlaytestRequested) return () => { active = false; };
    Promise.resolve().then(() => {
      if (active) setStageEncounterReady(false);
    });
    Promise.all([
      fetch("/api/studio/stage-encounters", { cache: "no-store" }).then((response) => response.ok ? response.json() : null),
      fetch("/assets/studio-plant-catalog.json", { cache: "no-store" }).then((response) => response.ok ? response.json() : null).catch(() => null)
    ]).then(async ([config, assets]) => {
      let localPlants = [];
      if (config?.localPlaytest === true) {
        const response = await fetch("/api/studio/assets?catalog=testing", { cache: "no-store" }).catch(() => null);
        if (response?.ok) {
          const localCatalog = await response.json().catch(() => null);
          localPlants = Array.isArray(localCatalog?.plants) ? localCatalog.plants : [];
        }
      }
      if (!active) return;
      setStageEncounter(config?.stages?.[String(stageParam === null ? 1 : Number(stageParam))] || null);
      setStageAssetRecords([...new Map([...((Array.isArray(assets?.plants) ? assets.plants : [])), ...localPlants].map((asset) => [asset.id, asset])).values()]);
      setStageEncounterReady(true);
    }).catch(() => {
      if (active) {
        setStageEncounter(null);
        setStageAssetRecords([]);
        setStageEncounterReady(true);
      }
    });
    return () => { active = false; };
  }, [isStagePlaytest, stageParam, studioPlaytestRequested]);

  useEffect(() => {
    let active = true;
    if (!studioPlaytestRequested) return () => { active = false; };
    fetch("/api/studio/session", { cache: "no-store" })
      .then((response) => response.ok ? response.json() : null)
      .then((session) => { if (active) setStudioSession({ checked: true, authenticated: session?.authenticated === true }); })
      .catch(() => { if (active) setStudioSession({ checked: true, authenticated: false }); });
    return () => { active = false; };
  }, [studioPlaytestRequested]);

  const authorizedStudioPlaytest = studioPlaytestRequested && studioSession.checked && studioSession.authenticated;
  const blockStudioPlaytest = studioPlaytestRequested && (!studioSession.checked || !studioSession.authenticated);
  const { unlocked, selected, ready } = JSON.parse(loadoutSnapshot);
  const [selectedOverride, setSelectedOverride] = useState(null);
  const activeStageNumber = stageParam === null ? 1 : Math.max(1, Math.min(24, Number(stageParam) || 1));
  const stagePlantRecipe = getStageDifficultyRecipe(activeStageNumber).plant;
  const stageRosterConfigured = stageEncounter?.plantsConfigured === true;
  const stagePlantEntries = (stageEncounter?.plants || []).filter((entry) => entry.enabled !== false && entry.visible !== false);
  const stagePlantIds = stageRosterConfigured ? [...new Set(stagePlantEntries.map((entry) => entry.id))] : [];
  const stagePackets = stageRosterConfigured
    ? [
        ...PLANT_PACKETS.filter((plant) => stagePlantIds.includes(plant.id)),
        ...stagePlantEntries
          .filter((entry) => !PLANT_PACKETS.some((plant) => plant.id === entry.id))
          .map((entry) => {
            const asset = stageAssetRecords.find((item) => item.id === entry.id);
            const combat = asset ? resolveStagePlantCombatProfile(asset.combat, { ...stagePlantRecipe, ...entry }) : null;
            return asset ? {
              id: entry.id,
              image: asset.path || "",
              atlasFormat: asset.atlasFormat,
              atlasFrames: asset.atlasFrames,
              rows: asset.rows || 1,
              columns: asset.columns || 1,
              frameCount: asset.frameCount || (Number(asset.rows || 1) * Number(asset.columns || 1)),
              en: asset.name || entry.id,
              ar: asset.name || entry.id,
              cost: Math.max(0, Number(combat?.energyCost) || 0),
              roleEn: "Stage plant",
              roleAr: "نبتة المرحلة"
            } : null;
          })
          .filter(Boolean)
      ]
    : PLANT_PACKETS;
  const stageUnlocked = stageRosterConfigured
    ? stagePlantEntries.filter((entry) => entry.unlocked !== false).map((entry) => entry.id)
    : unlocked;
  const selectionUnlocked = stageRosterConfigured ? stageUnlocked : unlocked;
  const selectionUnlockedKey = selectionUnlocked.join("|");
  const initialStageSelection = stageRosterConfigured
    ? stagePackets.filter((plant) => stageUnlocked.includes(plant.id)).map((plant) => plant.id).slice(0, MAX_SEED_PACKETS)
    : selected;
  const activeSelected = selectedOverride ?? initialStageSelection;
  const selectedPlants = stagePackets.filter((plant) => activeSelected.includes(plant.id));

  useEffect(() => {
    if (!stageRosterConfigured || !stageEncounterReady) return;
    Promise.resolve().then(() => {
      try {
        const key = "farmVsMonsters.selectedPlants.stage." + (stageParam === null ? 1 : Number(stageParam));
        const saved = window.localStorage.getItem(key);
        setSelectedOverride(saved ? normalizeStageSeedLoadout(JSON.parse(saved), selectionUnlockedKey.split("|").filter(Boolean)) : null);
      } catch {
        setSelectedOverride(null);
      }
    });
  }, [stageRosterConfigured, stageEncounterReady, stageEncounter, stageParam, selectionUnlockedKey]);

  const [battleStarted, setBattleStarted] = useState(false);
  const showBattle = battleStarted || (isStagePlaytest && (!studioPlaytestRequested || authorizedStudioPlaytest)) || (isStudioCharacterTestArena && authorizedStudioPlaytest);
  const [saveError, setSaveError] = useState(false);

  function togglePacket(id) {
    if (!selectionUnlocked.includes(id)) return;
    setSelectedOverride((currentValue) => {
      const current = currentValue ?? initialStageSelection;
      if (current.includes(id)) return current.filter((item) => item !== id);
      if (current.length >= MAX_SEED_PACKETS) return current;
      return stageRosterConfigured
        ? normalizeStageSeedLoadout([...current, id], selectionUnlocked)
        : normalizeSeedLoadout([...current, id], selectionUnlocked);
    });
  }

  function enterBattle() {
    if (studioPlaytestRequested) return;
    const safeLoadout = stageRosterConfigured
      ? normalizeStageSeedLoadout(activeSelected, selectionUnlocked)
      : normalizeSeedLoadout(activeSelected, selectionUnlocked);
    try {
      const storageKey = stageRosterConfigured
        ? "farmVsMonsters.selectedPlants.stage." + (stageParam === null ? 1 : Number(stageParam))
        : SEED_LOADOUT_STORAGE_KEY;
      window.localStorage.setItem(storageKey, JSON.stringify(safeLoadout));
      setSaveError(false);
    } catch {
      setSaveError(true);
      return;
    }
    setSelectedOverride(safeLoadout);
    setBattleStarted(true);
  }

  function goBack() {
    if (window.history.length > 1) window.history.back();
    else window.location.assign("/");
  }

  const plants = stageRosterConfigured ? stagePackets : PLANT_PACKETS;

  return <main className={`game-shell ${showBattle ? "game-shell-battle-only" : "game-shell-seed-entry"}`} dir={arabic ? "rtl" : "ltr"}>
    {blockStudioPlaytest ? (
      <section className="seed-selection-shell" aria-live="polite">
        <h1>{studioSession.checked ? (arabic ? "غير مصرح بالوصول" : "Administrator access required") : (arabic ? "جارٍ التحقق من صلاحية الاستديو…" : "Verifying Studio access…")}</h1>
        <p>{studioSession.checked ? (arabic ? "سجّل الدخول إلى الاستديو ثم أعد بدء اختبار المرحلة." : "Sign in to Studio, then restart this stage playtest.") : (arabic ? "لحظة من فضلك." : "Please wait.")}</p>
      </section>
    ) : !showBattle ? (
      <section className="seed-selection-shell seed-selection-reference" aria-labelledby="seed-selection-title">
        <header className="seed-selection-top">
          <div className="seed-selection-energy" aria-label={arabic ? "مجموعة النباتات" : "Plant collection"}>
            <span className="seed-selection-energy-icon">🌿</span>
            <span><small>{arabic ? "مجموعة النباتات" : "PLANT COLLECTION"}</small></span>
          </div>
          <div className="seed-selection-title-wrap">
            <span className="seed-selection-eyebrow">{arabic ? "استعد للمواجهة" : "PREPARE FOR BATTLE"}</span>
            <h1 id="seed-selection-title">{arabic ? "اختر نباتاتك" : "Choose Your Plants"}</h1>
          </div>
          <div className="seed-selection-ready">
            <span>{arabic ? "جاهز للمعركة" : "READY FOR BATTLE"}</span>
            <strong>{activeSelected.length}/{MAX_SEED_PACKETS}</strong>
            <i aria-hidden="true">✓</i>
          </div>
        </header>

        <section className="seed-selected-tray" aria-label={arabic ? "النباتات المختارة" : "Selected plants"}>
          <div className="seed-selected-tray-heading">
            <strong>{arabic ? "نباتاتك المختارة" : "YOUR SELECTED PLANTS"}</strong>
            <span>{activeSelected.length} / {MAX_SEED_PACKETS}</span>
          </div>
          <div className="seed-selected-slots">
            {Array.from({ length: MAX_SEED_PACKETS }, (_, index) => {
              const plant = selectedPlants[index];
              return <div className={`seed-selected-slot ${plant ? "has-plant" : ""}`} key={plant?.id || `empty-${index}`}>
                {plant ? (
                  <>
                    <span className="seed-selected-slot-art">
                      {plant.atlasFormat && Array.isArray(plant.atlasFrames) && plant.atlasFrames.length > 0
                        ? <StudioAssetThumbnail asset={plant} src={plant.image} alt="" className="seed-choice-art-media" decorative thumbnailFit="contain" />
                        : <SpriteThumbnail src={plant.image} rows={plant.rows || 1} columns={plant.columns || 1} frameCount={plant.frameCount || 1} alt="" className="seed-choice-art-media" decorative fit="contain" />}
                    </span>
                    <span className="seed-selected-slot-cost">🍄 {plant.cost}</span>
                    <button type="button" className="seed-selected-remove" onClick={() => togglePacket(plant.id)} aria-label={arabic ? "إزالة النبتة" : "Remove plant"}>×</button>
                  </>
                ) : <span className="seed-selected-empty">＋</span>}
              </div>;
            })}
          </div>
        </section>

        <div className="seed-selection-catalog-heading">
          <div><strong>{arabic ? "مخزن النباتات" : "PLANT COLLECTION"}</strong><span>{arabic ? "اختر البطاقات التي تريد حملها إلى المعركة" : "Choose the plants you want to take into battle"}</span></div>
          <span className="seed-selection-catalog-count">{plants.length} {arabic ? "نبات" : "PLANTS"}</span>
        </div>

        <div className="seed-packet-grid seed-packet-grid-reference">
          {!stageEncounterReady ? (
            <p className="seed-selection-loading">{arabic ? "جارٍ تحميل نباتات المرحلة…" : "Loading stage plants…"}</p>
          ) : plants.length === 0 ? (
            <p className="seed-selection-loading">{arabic ? "لا توجد نباتات متاحة لهذه المرحلة حالياً." : "No plants are available for this stage yet."}</p>
          ) : plants.map((plant) => {
            const isUnlocked = selectionUnlocked.includes(plant.id);
            const isSelected = activeSelected.includes(plant.id);
            return <button
              type="button"
              key={plant.id}
              className={`seed-choice-card seed-choice-card-reference ${isSelected ? "is-selected" : ""} ${!isUnlocked ? "is-locked" : ""}`}
              onClick={() => togglePacket(plant.id)}
              disabled={!ready || !isUnlocked || (!isSelected && activeSelected.length >= MAX_SEED_PACKETS)}
              aria-pressed={isSelected}
              aria-label={`${arabic ? plant.ar : plant.en}: ${isSelected ? (arabic ? "محدد" : "Selected") : (arabic ? "غير محدد" : "Not selected")}`}
            >
              <span className="seed-choice-check">{!isUnlocked ? "🔒" : isSelected ? "✓" : "+"}</span>
              <span className="seed-choice-art">
                {plant.atlasFormat && Array.isArray(plant.atlasFrames) && plant.atlasFrames.length > 0
                  ? <StudioAssetThumbnail asset={plant} src={plant.image} alt="" className="seed-choice-art-media" decorative thumbnailFit="contain" />
                  : <SpriteThumbnail src={plant.image} rows={plant.rows || 1} columns={plant.columns || 1} frameCount={plant.frameCount || 1} alt="" className="seed-choice-art-media" decorative fit="contain" />}
              </span>
              <span className="seed-choice-cost"><strong>{plant.cost}</strong></span>
            </button>;
          })}
        </div>

        <footer className="seed-selection-footer seed-selection-footer-reference">
          <div className="seed-selection-tip"><span>🌱</span>{arabic ? "وازن بين الهجوم والدفاع وإنتاج الطاقة." : "Balance attack, defense, and energy production."}</div>
          <div className="seed-selection-actions">
            <button type="button" className="seed-back-button" onClick={goBack}>{arabic ? "عودة" : "Back"}</button>
            <button type="button" className="seed-start-button seed-start-button-clay" onClick={enterBattle} disabled={!ready || !stageEncounterReady || plants.length === 0 || activeSelected.length === 0}>
              <span aria-hidden="true">⚔️</span>{arabic ? "ابدأ المعركة" : "Start Battle"}
            </button>
          </div>
          {saveError && <p className="seed-save-error" role="alert">{t("Could not save your loadout. Check browser storage and try again.")}</p>}
        </footer>
      </section>
    ) : (
      <section className="game-panel" aria-label={t("Stone age battle arena")}>
        <PhaserGame studioHudEditorPreview={studioHudEditorPreviewRequested} />
      </section>
    )}
    <style jsx global>{`
      .game-shell-seed-entry {
        min-height:100dvh;padding:clamp(10px,2vw,24px);
        background:
          radial-gradient(ellipse at 50% -12%,rgba(111,157,49,.38),transparent 48%),
          linear-gradient(180deg,#172b1b 0%,#263d25 48%,#101e15 100%);
      }
      .seed-selection-reference {
        width:min(1320px,100%);min-height:calc(100dvh - 2 * clamp(10px,2vw,24px));
        margin:0 auto;padding:clamp(12px,2vw,24px);
        border:1px solid rgba(255,235,178,.32);border-radius:24px;
        background:linear-gradient(180deg,rgba(22,28,18,.96),rgba(12,18,13,.98));
        box-shadow:inset 0 1px 0 rgba(255,255,255,.12),0 18px 55px rgba(0,0,0,.4);
        color:#fff5d8;
      }
      .seed-selection-top {
        display:grid;grid-template-columns:minmax(150px,1fr) minmax(240px,2fr) minmax(150px,1fr);
        align-items:center;gap:14px;margin-bottom:16px;
      }
      .seed-selection-energy,.seed-selection-ready {
        min-height:76px;padding:10px 14px;display:flex;align-items:center;gap:12px;
        border:2px solid #6f4a24;border-radius:15px;
        background:linear-gradient(180deg,#8b5a2c,#4c2e19);
        box-shadow:inset 0 1px 0 #f7d18b66,0 5px 0 #24160d;
      }
      .seed-selection-energy-icon {font-size:38px;color:#ffe36a;text-shadow:0 2px 6px #ff9e22;}
      .seed-selection-energy strong {display:block;font-size:clamp(25px,3vw,36px);line-height:1;color:#fff4d1;}
      .seed-selection-energy small,.seed-selection-ready>span {display:block;font-size:10px;font-weight:900;letter-spacing:.08em;color:#e8c99a;}
      .seed-selection-title-wrap{text-align:center}
      .seed-selection-eyebrow{font-size:10px;font-weight:1000;letter-spacing:.2em;color:#c5e77a}
      .seed-selection-title-wrap h1{margin:4px 0 0;color:#fff1b7;font-size:clamp(30px,4vw,48px);line-height:1.15;text-shadow:0 3px 0 #3b2711,0 5px 14px #000}
      .seed-selection-ready{justify-content:center;position:relative;padding-inline-end:52px}
      .seed-selection-ready strong{font-size:clamp(23px,3vw,34px);color:#ffe66a;line-height:1}
      .seed-selection-ready i{position:absolute;inset-inline-end:12px;width:34px;height:34px;display:grid;place-items:center;border-radius:50%;background:#74bd24;color:white;font-size:24px;font-style:normal;box-shadow:0 2px 0 #345d14}
      .seed-selected-tray{padding:12px 14px;margin-bottom:18px;border:2px solid #79552f;border-radius:17px;background:linear-gradient(180deg,#2c281b,#17170f);box-shadow:inset 0 1px 0 #fff2c522,0 5px 0 #080b08}
      .seed-selected-tray-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:10px;color:#f5d991;font-size:11px;font-weight:1000;letter-spacing:.1em}
      .seed-selected-tray-heading span{padding:4px 10px;border-radius:99px;background:#4e7224;color:#f4ffd8;font-size:12px;letter-spacing:0}
      .seed-selected-slots{display:grid;grid-template-columns:repeat(${MAX_SEED_PACKETS},minmax(0,1fr));gap:9px}
      .seed-selected-slot{position:relative;min-width:0;min-height:84px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;border:1px solid #5b5039;border-radius:11px;background:linear-gradient(145deg,#101510,#24251a);color:#a7a58d}
      .seed-selected-slot.has-plant{border-color:#a6d94d;background:linear-gradient(145deg,#263a18,#121e12);box-shadow:inset 0 0 0 1px #d5f59b55,0 0 12px #80c72b22}
      .seed-selected-slot-art{width:48px;height:48px;display:grid;place-items:center;overflow:hidden}
      .seed-selected-slot-art .seed-choice-art-media{width:100%;height:100%;object-fit:contain}
      .seed-selected-slot-name{max-width:100%;padding:0 4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10px;font-weight:800;color:#f7f0d7}
      .seed-selected-empty{font-size:25px;opacity:.5}
      .seed-selected-remove{position:absolute;top:3px;inset-inline-end:4px;width:20px;height:20px;border:0;border-radius:50%;background:#a53a27;color:white;font-size:16px;line-height:1;cursor:pointer}
      .seed-selection-catalog-heading{display:flex;align-items:end;justify-content:space-between;gap:12px;margin:0 2px 10px}
      .seed-selection-catalog-heading>div{display:flex;flex-direction:column;gap:3px}
      .seed-selection-catalog-heading strong{font-size:13px;letter-spacing:.12em;color:#e8d69e}
      .seed-selection-catalog-heading span{font-size:11px;color:#aaa78e}
      .seed-selection-catalog-count{padding:5px 10px;border:1px solid #66823b;border-radius:99px;color:#d9f4a4!important;background:#26391c}
      .seed-packet-grid-reference{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:10px;max-height:min(44vh,510px);overflow-y:auto;overscroll-behavior:contain;padding:5px 5px 12px;scrollbar-width:thin;scrollbar-color:#9c7b43 #181a13}
      .seed-choice-card-reference{position:relative;min-width:0;min-height:142px;padding:10px 7px 9px;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:4px;border:2px solid #57452b!important;border-radius:12px!important;background:linear-gradient(145deg,#1c2119,#0d130e)!important;color:#fff!important;box-shadow:inset 0 1px 0 #ffffff18,0 4px 0 #080b08,0 7px 12px #0008!important;transition:transform .14s,border-color .14s,filter .14s}
      .seed-choice-card-reference:hover:not(:disabled){transform:translateY(-3px);border-color:#b9d96b!important;filter:brightness(1.13)}
      .seed-choice-card-reference.is-selected{border-color:#d6f27b!important;background:linear-gradient(145deg,#344d1f,#192716)!important;box-shadow:inset 0 0 0 2px #c5ee6d55,0 0 0 2px #6a9e31,0 4px 0 #080b08!important}
      .seed-choice-card-reference .seed-choice-check{position:absolute;top:5px;inset-inline-end:6px;z-index:2;width:22px;height:22px;display:grid;place-items:center;border-radius:50%;background:#20261b;color:#e8efc6;font-size:15px;font-weight:1000}
      .seed-choice-card-reference.is-selected .seed-choice-check{background:#80bd2d;color:white}
      .seed-choice-card-reference .seed-choice-art{width:min(100%,88px);height:88px;margin-inline:auto;display:grid;place-items:center;overflow:hidden}
      .seed-choice-card-reference .seed-choice-art-media{width:100%;height:100%;max-width:100%;object-fit:contain;filter:drop-shadow(0 3px 3px #0009)}
      .seed-choice-card-reference strong{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;font-weight:900;color:#fff4d8!important}
      .seed-choice-card-reference small{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:9px;color:#b8c99a!important}
      .seed-choice-card-reference .seed-choice-cost{margin-top:2px;padding:2px 8px;border:1px solid #9a8b48;border-radius:99px;background:#45401e!important;color:#ffe58b!important;font-size:10px;font-weight:900}
      .seed-choice-card-reference.is-locked{filter:grayscale(.65) brightness(.7)}
      .seed-selection-loading{grid-column:1/-1;padding:26px;text-align:center;color:#e8d69e}
      .seed-selection-footer-reference{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-top:14px;padding-top:12px;border-top:1px solid #ffffff20}
      .seed-selection-footer-reference .seed-selection-tip{color:#c3d39e;font-size:12px}
      .seed-selection-actions{display:flex;align-items:center;gap:12px}
      .seed-back-button,.seed-selection-footer-reference .seed-start-button-clay{min-width:150px;min-height:52px;padding:10px 22px;border:2px solid #9c7945;border-radius:13px;font:inherit;font-weight:1000;cursor:pointer;box-shadow:inset 0 1px 0 #fff8,0 5px 0 #080b08,0 8px 14px #0008;transition:transform .14s,filter .14s}
      .seed-back-button{background:linear-gradient(180deg,#4d91d4,#17549a);color:#fff}
      .seed-selection-footer-reference .seed-start-button-clay{background:linear-gradient(180deg,#a8df43,#4d9418);color:#18310b;border-color:#d3f18a;text-shadow:0 1px #efffc4}
      .seed-back-button:hover,.seed-selection-footer-reference .seed-start-button-clay:hover:not(:disabled){transform:translateY(-2px);filter:brightness(1.1)}
      .seed-selection-footer-reference .seed-start-button-clay:disabled{opacity:.48;cursor:not-allowed;filter:grayscale(.5)}
      .seed-selection-footer-reference .seed-selection-actions{align-items:center}
      @media(max-width:900px){.seed-packet-grid-reference{grid-template-columns:repeat(5,minmax(0,1fr));max-height:none}.seed-selection-reference{min-height:0}}
      @media(max-width:600px){
        .game-shell-seed-entry{padding:7px}
        .seed-selection-reference{padding:10px;border-radius:16px}
        .seed-selection-top{grid-template-columns:1fr 1.4fr;gap:8px}
        .seed-selection-title-wrap{grid-column:1/-1;grid-row:1;text-align:center;padding:5px 0}
        .seed-selection-energy,.seed-selection-ready{min-height:58px;padding:7px 9px;gap:7px}
        .seed-selection-energy-icon{font-size:27px}
        .seed-selection-energy strong,.seed-selection-ready strong{font-size:22px}
        .seed-selection-energy small,.seed-selection-ready>span{font-size:8px}
        .seed-selection-ready i{width:26px;height:26px;font-size:18px;inset-inline-end:8px}
        .seed-selected-tray{padding:9px;margin-bottom:13px}
        .seed-selected-slots{gap:5px}
        .seed-selected-slot{min-height:72px}
        .seed-selected-slot-art{width:40px;height:40px}
        .seed-selected-slot-name{font-size:8px}
        .seed-packet-grid-reference{grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;max-height:none;padding:2px 2px 8px}
        .seed-choice-card-reference{min-height:126px;padding:8px 5px}
        .seed-choice-card-reference .seed-choice-art{width:min(100%,76px);height:76px}
        .seed-choice-card-reference strong{font-size:11px}
        .seed-selection-footer-reference{align-items:stretch;flex-direction:column}
        .seed-selection-actions{width:100%;display:grid;grid-template-columns:.8fr 1.2fr}
        .seed-back-button,.seed-selection-footer-reference .seed-start-button-clay{min-width:0;width:100%;padding-inline:10px}
      }
      @media(max-width:360px){.seed-selected-slot{min-height:62px}.seed-selected-slot-art{width:34px;height:34px}.seed-packet-grid-reference{grid-template-columns:repeat(2,minmax(0,1fr))}}
      @media(prefers-reduced-motion:reduce){.seed-choice-card-reference,.seed-back-button,.seed-selection-footer-reference .seed-start-button-clay{transition:none}}
      .seed-choice-card-reference{min-height:0!important;padding:8px 6px!important;gap:5px!important;display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important}
      .seed-choice-card-reference .seed-choice-art{width:min(100%,76px)!important;height:76px!important;min-height:76px!important;margin-inline:auto;display:grid;place-items:center;overflow:hidden}
      .seed-choice-card-reference .seed-choice-art-media{width:100%!important;height:100%!important;max-width:100%!important;max-height:100%!important;object-fit:contain!important}
      .seed-choice-card-reference .seed-choice-cost{display:block!important;margin:0!important;padding:3px 9px!important;border-radius:99px;background:#4a421f;color:#ffe58b!important;font-size:12px!important;font-weight:900}
      .seed-selected-slot-cost{color:#ffe58b;font-size:11px;font-weight:900}
      .seed-selected-slot-art{width:42px!important;height:42px!important}
      .seed-selected-slot-art img,.seed-selected-slot-art .seed-choice-art-media{width:100%;height:100%;object-fit:contain}
      @media(max-width:600px){.seed-choice-card-reference .seed-choice-art{width:66px!important;height:66px!important;min-height:66px!important}.seed-choice-card-reference{padding:6px 4px!important}.seed-selected-slot-art{width:34px!important;height:34px!important}}

      /* The same canonical 100 × 200 portrait card and mushroom currency frame used by the stage roster. */
      .seed-packet-grid-reference{grid-template-columns:repeat(auto-fit,100px)!important;justify-content:center;gap:12px!important}
      .seed-packet-grid-reference .seed-choice-card-reference{
        box-sizing:border-box;width:100px!important;min-width:100px!important;max-width:100px!important;
        height:200px!important;min-height:200px!important;max-height:200px!important;
        padding:2px!important;gap:0!important;justify-content:flex-start!important;overflow:hidden!important;
      }
      .seed-packet-grid-reference .seed-choice-card-reference .seed-choice-art{
        flex:0 0 150px!important;width:90px!important;height:150px!important;min-height:150px!important;
        margin:2px auto 0;display:grid;place-items:center;overflow:hidden;
      }
      .seed-packet-grid-reference .seed-choice-card-reference .seed-choice-art-media{
        width:90px!important;height:150px!important;max-width:90px!important;max-height:150px!important;object-fit:contain!important;
      }
      .seed-packet-grid-reference .seed-choice-card-reference .seed-choice-cost{
        box-sizing:border-box;position:absolute;inset-inline:0;inset-block-end:0;
        width:100%;height:39px;margin:0!important;padding:0 12px 1px 42px!important;
        display:flex!important;align-items:center;justify-content:flex-end;
        border:0!important;border-radius:0 0 10px 10px!important;
        background:url("/assets/items/ui/Mushroom currency counter frame.png") center / 100% 100% no-repeat!important;
        background-image:url("/assets/items/ui/Mushroom currency counter frame.png")!important;
        background-color:transparent!important;
        background-position:center;background-repeat:no-repeat;background-size:100% 100%;
        color:#fff5cb!important;font-size:15px!important;font-weight:1000;line-height:1;
        text-shadow:0 1px 2px #4b2b0d;direction:ltr;
      }
      .seed-packet-grid-reference .seed-choice-card-reference .seed-choice-cost strong{font:inherit}
      .seed-packet-grid-reference .seed-choice-card-reference .seed-choice-check{z-index:2}
    `}</style>
  </main>;
}
