export const CAMPAIGN_WORLD_NODES = Object.freeze([
  { id: 1, ar: "وادي المزرعة", en: "Farm Valley", icon: "🌻", theme: "farm" },
  { id: 2, ar: "ساحل النخيل", en: "Palm Coast", icon: "🏝️", theme: "coast" },
  { id: 3, ar: "حقول السكة المهجورة", en: "Forgotten Rail Fields", icon: "🚂", theme: "frontier" },
  { id: 4, ar: "هضبة الربيع المتجمد", en: "Frozen Spring Highlands", icon: "❄️", theme: "ice" },
  { id: 5, ar: "المدينة المائية الغارقة", en: "Sunken Water City", icon: "🏛️", theme: "flood" },
  { id: 6, ar: "حدائق التروس", en: "Clockwork Gardens", icon: "⚙️", theme: "clockwork" },
  { id: 7, ar: "واحة الأرواح", en: "Spirit Oasis", icon: "🌙", theme: "spirit" },
  { id: 8, ar: "مهرجان الزهور", en: "Flower Festival", icon: "🎪", theme: "festival" },
  { id: 9, ar: "الأدغال البدائية", en: "Primeval Jungle", icon: "🌴", theme: "jungle" },
  { id: 10, ar: "كهف الكريستال المتوهج", en: "Glowing Crystal Cave", icon: "💎", theme: "crystal" },
  { id: 11, ar: "واحة النخيل العذبة", en: "Fresh Palm Oasis", icon: "🌴", theme: "oasis" },
  { id: 12, ar: "هضبة الينابيع الدافئة", en: "Warm Springs Plateau", icon: "♨️", theme: "spring" },
  { id: 13, ar: "غابة الفطر العجيبة", en: "Wonder Mushroom Forest", icon: "🍄", theme: "mushroom" },
  { id: 14, ar: "وادي العظام المزهر", en: "Blooming Bone Valley", icon: "🦴", theme: "bone" },
  { id: 15, ar: "جزيرة السندباد الخضراء", en: "Sindbad's Green Island", icon: "🌿", theme: "island" },
  { id: 16, ar: "جزيرة السحاب الطائرة", en: "Floating Cloud Island", icon: "☁️", theme: "cloud" },
  { id: 17, ar: "مستنقع الزنبق", en: "Lily Marsh", icon: "🪷", theme: "marsh" },
  { id: 18, ar: "وادي البلورات المزهرة", en: "Blooming Crystal Valley", icon: "🔮", theme: "gem" },
  { id: 19, ar: "وادي نسيم العواصف", en: "Stormwind Valley", icon: "🌪️", theme: "storm" },
  { id: 20, ar: "غابة الرعد الجوية", en: "Sky Thunder Forest", icon: "🌩️", theme: "thunder" },
  { id: 21, ar: "القلعة الحجرية الخضراء", en: "Green Stone Castle", icon: "🏰", theme: "castle" },
  { id: 22, ar: "وادي النهر المتدفق", en: "Rushing River Valley", icon: "🌊", theme: "river" },
  { id: 23, ar: "وادي الديناصورات العشبي", en: "Dinosaur Grasslands", icon: "🦕", theme: "dinosaur" },
  { id: 24, ar: "قلعة الزهور الكبرى", en: "Grand Flower Castle", icon: "🌸", theme: "final" }
]);

export function getPublishedCampaignStages(config) {
  return Object.fromEntries(Object.entries(config?.stages || {}).filter(([id, stage]) =>
    /^(?:[1-9]|1[0-9]|2[0-4])$/.test(id) && stage?.published === true
  ));
}

export function getCampaignStageAccess(stageId, publishedStages, unlockedStage) {
  const id = Number(stageId);
  const published = Boolean(publishedStages?.[String(id)]);
  return {
    published,
    unlocked: published && Number.isInteger(id) && id >= 1 && id <= 24 && id <= unlockedStage
  };
}
