"use client";

import { useSyncExternalStore, useState, useEffect } from "react";
import PhaserGame from "../../game/PhaserGame";
import { MAX_SEED_PACKETS } from "../../game/rules/seedLoadout.mjs";
import { canonicalPlantId } from "../../game/studio/plantIdentity.mjs";
import { useLocale } from "../LocaleProvider";
import SpriteThumbnail from "../components/SpriteThumbnail.jsx";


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

export default function GamePage() {
  const { t, locale } = useLocale();
  const arabic = locale === "ar";
  const locationSearch = useSyncExternalStore(subscribeToLocation, getLocationSearchSnapshot, () => "");
  const stageParam = new URLSearchParams(locationSearch).get("stage");
  const isStagePlaytest = stageParam !== null && Number.isInteger(Number(stageParam)) && Number(stageParam) >= 1;
  const studioPlaytestRequested = new URLSearchParams(locationSearch).get("studioPlaytest") === "1";
  const [studioSession, setStudioSession] = useState({ checked: false, authenticated: false });
  const [stageEncounter, setStageEncounter] = useState(null);
  const [stageEncounterReady, setStageEncounterReady] = useState(false);
  const [stageAssetRecords, setStageAssetRecords] = useState([]);
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) setStageEncounterReady(false);
    });
    Promise.all([
      fetch("/api/studio/stage-encounters", { cache: "no-store" }).then((response) => response.ok ? response.json() : null),
      fetch("/assets/studio-plant-catalog.json", { cache: "no-store" }).then((response) => response.ok ? response.json() : null).catch(() => null),
      fetch("/api/studio/assets?catalog=testing", { cache: "no-store", credentials: "same-origin" }).then((response) => response.ok ? response.json() : null).catch(() => null)
    ]).then(([config, assets, testing]) => {
      if (!active) return;
      setStageEncounter(config?.stages?.[String(stageParam === null ? 1 : Number(stageParam))] || null);
      const publishedPlants = Array.isArray(assets?.plants) ? assets.plants : [];
      const testingPlants = Array.isArray(testing?.plants) ? testing.plants : Array.isArray(testing?.assets) ? testing.assets : [];
      setStageAssetRecords([...publishedPlants, ...testingPlants]);
      setStageEncounterReady(true);
    }).catch(() => {
      if (active) {
        setStageEncounter(null);
        setStageAssetRecords([]);
        setStageEncounterReady(true);
      }
    });
    return () => { active = false; };
  }, [isStagePlaytest, stageParam]);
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
  const [selectedOverride, setSelectedOverride] = useState(null);
  const stageRosterConfigured = stageEncounter?.plantsConfigured === true;
  const stagePlantEntries = (stageEncounter?.plants || []).filter((entry) => entry.enabled !== false && entry.visible !== false);
  const stagePlantIds = stageRosterConfigured
    ? [...new Set(stagePlantEntries.map((entry) => canonicalPlantId(entry.id)))]
    : [];
  const stagePackets = stageRosterConfigured
    ? stagePlantEntries.map((entry) => {
        const asset = stageAssetRecords.find((item) => canonicalPlantId(item.id) === canonicalPlantId(entry.id));
        if (!asset) return null;
        return {
          id: canonicalPlantId(entry.id),
          image: asset.previewUrl || asset.path || "",
          rows: asset.rows || 1,
          columns: asset.columns || 1,
          frameCount: asset.frameCount || (Number(asset.rows || 1) * Number(asset.columns || 1)),
          en: asset.name || asset.id,
          ar: asset.nameAr || asset.name || asset.id,
          cost: Math.max(0, Number(asset.combat?.energyCost) || 0),
          roleEn: asset.combat?.mode || "Plant",
          roleAr: asset.combat?.mode || "نبتة"
        };
      }).filter(Boolean)
    : [];
  const stageUnlocked = stageRosterConfigured
    ? stagePlantEntries.filter((entry) => entry.unlocked !== false).map((entry) => canonicalPlantId(entry.id))
    : [];
  const selectionUnlocked = stageUnlocked;
  const selectionUnlockedKey = selectionUnlocked.join("|");
  const initialStageSelection = stagePackets.filter((plant) => stageUnlocked.includes(plant.id)).map((plant) => plant.id).slice(0, MAX_SEED_PACKETS);
  const activeSelected = selectedOverride ?? initialStageSelection;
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
  const showBattle = battleStarted || (isStagePlaytest && (!studioPlaytestRequested || authorizedStudioPlaytest));
  const [saveError, setSaveError] = useState(false);


  function togglePacket(id) {
    if (!stageRosterConfigured || !selectionUnlocked.includes(id)) return;
    setSelectedOverride((currentValue) => {
      const current = currentValue ?? initialStageSelection;
      if (current.includes(id)) return current.filter((item) => item !== id);
      if (current.length >= MAX_SEED_PACKETS) return current;
      return normalizeStageSeedLoadout([...current, id], selectionUnlocked);
    });
  }

  function enterBattle() {
    const safeLoadout = normalizeStageSeedLoadout(activeSelected, selectionUnlocked);
    try {
      const storageKey = "farmVsMonsters.selectedPlants.stage." + (stageParam === null ? 1 : Number(stageParam));
      window.localStorage.setItem(storageKey, JSON.stringify(safeLoadout));
      setSaveError(false);
    } catch {
      setSaveError(true);
      return;
    }
    setSelectedOverride(safeLoadout);
    setBattleStarted(true);
  }

  return <main className="game-shell game-shell-seed-entry" dir={arabic ? "rtl" : "ltr"}>
    {blockStudioPlaytest ? <section className="seed-selection-shell" aria-live="polite"><h1>{studioSession.checked ? (arabic ? "غير مصرح بالوصول" : "Administrator access required") : (arabic ? "جارٍ التحقق من صلاحية الاستديو…" : "Verifying Studio access…")}</h1><p>{studioSession.checked ? (arabic ? "سجّل الدخول إلى الاستديو ثم أعد بدء اختبار المرحلة." : "Sign in to Studio, then restart this stage playtest.") : (arabic ? "لحظة من فضلك." : "Please wait.")}</p></section> : !showBattle ? <section className="seed-selection-shell" aria-labelledby="seed-selection-title">
      <div className="seed-selection-heading">
        <span className="seed-selection-eyebrow">{t("BEFORE THE BATTLE")}</span>
        <h1 id="seed-selection-title">{t("Choose your seed packets")}</h1>
        <p>{arabic ? "اختر من نباتات المرحلة التي يديرها Studio فقط." : "Choose only from this stage’s Studio-managed plant roster."}</p>
      </div>

      <div className="seed-selection-status">
        <span>{t("YOUR SEED BANK")}</span>
        <strong>{activeSelected.length} / {MAX_SEED_PACKETS}</strong>
      </div>

      <div className="seed-packet-grid">
        {!stageEncounterReady ? <p>{arabic ? "جارٍ تحميل نباتات المرحلة…" : "Loading stage plants…"}</p> : !stageRosterConfigured ? <p>{arabic ? "لم يجهّز Studio تشكيلة نباتات لهذه المرحلة بعد." : "Studio has not configured a plant roster for this stage yet."}</p> : stagePackets.map((plant) => {
          const isUnlocked = selectionUnlocked.includes(plant.id);
          const isSelected = activeSelected.includes(plant.id);
          const isRequired = false;
          return <button
            type="button"
            key={plant.id}
            className={`seed-choice-card ${isSelected ? "is-selected" : ""} ${!isUnlocked ? "is-locked" : ""}`}
            onClick={() => togglePacket(plant.id)}
            disabled={!stageEncounterReady || !stageRosterConfigured || !isUnlocked || isRequired}
            aria-pressed={isSelected}
            aria-label={`${arabic ? plant.ar : plant.en}: ${isSelected ? t("Selected") : t("Not selected")}`}
          >
            <span className="seed-choice-check">{!isUnlocked ? "🔒" : isSelected ? "✓" : "+"}</span>
            <span className="seed-choice-art"><SpriteThumbnail src={plant.image} rows={plant.rows || 1} columns={plant.columns || 1} frameCount={plant.frameCount || 1} alt="" className="seed-choice-art-media" decorative /></span>
            <strong>{arabic ? plant.ar : plant.en}</strong>
            <small>{arabic ? plant.roleAr : plant.roleEn}</small>
            <span className="seed-choice-cost">🍄 {plant.cost}</span>
            {isRequired && <span className="seed-required-label">{t("STARTER")}</span>}
            {!isUnlocked && <span className="seed-locked-label">{arabic ? "مقفولة في إعدادات المرحلة" : "Locked in stage settings"}</span>}
          </button>;
        })}
      </div>

      <div className="seed-selection-footer">
        <div className="seed-selection-tip"><span>🌱</span>{t("Tip: bring an attacker, an energy producer, and a mix of support plants.")}</div>
        <div className="seed-selection-actions">
          <button type="button" className="seed-start-button seed-start-button-clay" onClick={enterBattle} disabled={!stageEncounterReady || !stageRosterConfigured || activeSelected.length < 1}>
            <span aria-hidden="true">⚔️</span>{t("Enter the battlefield")}
          </button>
        </div>
        {saveError && <p className="seed-save-error" role="alert">{t("Could not save your loadout. Check browser storage and try again.")}</p>}
      </div>
    </section> : <>
      <section className="game-panel" aria-label={t("Stone age battle arena")}><PhaserGame /></section>
      <p className="prototype-note">{t("A prehistoric farm-defense battle. Gather mushroom energy, raise living defenders, and keep the tribe's home safe.")}</p>
    </>}
    <style jsx global>{`
      .game-shell-seed-entry { min-height: 100dvh; padding: clamp(10px, 2vw, 24px); }
      .game-shell-seed-entry .seed-start-button-clay {
        position: relative; isolation: isolate; overflow: hidden;
        min-height: 62px; min-width: min(300px, 100%); padding: 13px 30px;
        gap: 12px; border: 3px solid #4a2b13; border-radius: 15px;
        outline: 1px solid #f8e8bd; outline-offset: -7px;
        background: linear-gradient(180deg, #f7dfaa 0%, #d5a45d 48%, #a96e36 100%);
        color: #38200e; font: inherit; font-size: 17px; font-weight: 1000;
        text-shadow: 0 1px 0 #fff0ca;
        box-shadow: inset 0 3px 0 #fff3d3, inset 0 -4px 0 #865022,
          0 6px 0 #39200f, 0 11px 20px #160c0788;
        cursor: pointer; transition: transform .16s ease, filter .16s ease, box-shadow .16s ease;
      }
      .game-shell-seed-entry .seed-start-button-clay::before {
        content: ""; position: absolute; inset: 5px; z-index: -1; pointer-events: none;
        border: 1px solid #fff0c477; border-radius: 9px;
        background: linear-gradient(110deg, #fff5d533, transparent 45%, #6e3d1718);
      }
      .game-shell-seed-entry .seed-start-button-clay:hover:not(:disabled) {
        transform: translateY(-3px); filter: brightness(1.08);
        box-shadow: inset 0 3px 0 #fff7df, inset 0 -4px 0 #865022,
          0 9px 0 #39200f, 0 15px 24px #160c07aa;
      }
      .game-shell-seed-entry .seed-start-button-clay:active:not(:disabled) {
        transform: translateY(3px);
        box-shadow: inset 0 2px 0 #fff3d3, 0 2px 0 #39200f;
      }
      .game-shell-seed-entry .seed-start-button-clay:focus-visible {
        outline: 3px solid #fff0a8; outline-offset: 4px;
      }
      .game-shell-seed-entry .seed-start-button-clay:disabled {
        filter: grayscale(.55); opacity: .62; cursor: not-allowed;
      }
      @media (max-width: 760px) {
        .game-shell-seed-entry .seed-selection-actions { align-items: stretch; }
        .game-shell-seed-entry .seed-start-button-clay { width: 100%; }
      }
    `}</style>
  </main>;
}
