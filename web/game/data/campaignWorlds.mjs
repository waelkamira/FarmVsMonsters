export const CAMPAIGN_WORLDS = Object.freeze([
  {
    id: "farm-valley",
    name: "Farm Valley",
    ar: "وادي المزرعة",
    subtitle: "The first defense begins at home",
    subtitleAr: "بداية الدفاع عن أرض المزرعة",
    theme: "farm",
    icon: "🌻",
    description: "Rolling fields and familiar farm paths around the farm.",
    descriptionAr: "حقول خضراء وطرق مألوفة حول المزرعة."
  },
  {
    id: "broken-coast",
    name: "The Broken Coast",
    ar: "الساحل المحطّم",
    subtitle: "A dangerous shore beyond the valley",
    subtitleAr: "ساحل خطير خلف الوادي",
    theme: "coast",
    icon: "🌊",
    description: "Cliffs, tidal paths, and creatures from the deep.",
    descriptionAr: "منحدرات ومسارات مدّية ووحوش قادمة من الأعماق."
  },
  {
    id: "rustrail-frontier",
    name: "Rustrail Frontier",
    ar: "حدود السكة الصدئة",
    subtitle: "A wild frontier of old railways",
    subtitleAr: "حدود برية تعبرها سكك حديدية قديمة",
    theme: "frontier",
    icon: "🚂",
    description: "Dusty tracks, abandoned stations, and fast-moving threats.",
    descriptionAr: "سكك مغبرة ومحطات مهجورة وتهديدات سريعة."
  },
  {
    id: "frozen-highlands",
    name: "The Frozen Highlands",
    ar: "المرتفعات المتجمّدة",
    subtitle: "A land of ice and fierce winds",
    subtitleAr: "أرض الجليد والرياح القاسية",
    theme: "ice",
    icon: "❄️",
    description: "Slippery ground, freezing gusts, and resilient monsters.",
    descriptionAr: "أرض زلقة ورياح قارسة ووحوش شديدة التحمل."
  },
  {
    id: "sunken-city",
    name: "The Overgrown Sunken City",
    ar: "المدينة الغارقة المتوحشة",
    subtitle: "Ancient streets reclaimed by nature",
    subtitleAr: "شوارع أثرية استعادت الطبيعة السيطرة عليها",
    theme: "jungle",
    icon: "🌿",
    description: "Ruins, tangled roots, hidden paths, and forgotten treasures.",
    descriptionAr: "أطلال وجذور متشابكة وطرق خفية وكنوز منسية."
  },
  {
    id: "clockwork-wastes",
    name: "The Clockwork Wastes",
    ar: "أراضي التروس",
    subtitle: "A mechanical desert of strange machines",
    subtitleAr: "صحراء آلية مليئة بالآلات الغريبة",
    theme: "tech",
    icon: "⚙️",
    description: "Moving machinery, linked mechanisms, and armored enemies.",
    descriptionAr: "آلات متحركة وآليات مترابطة وأعداء مدرعون."
  },
  {
    id: "moonlit-necropolis",
    name: "The Moonlit Necropolis",
    ar: "مدينة الموتى تحت ضوء القمر",
    subtitle: "A silent realm that wakes after dark",
    subtitleAr: "عالم صامت يستيقظ بعد حلول الظلام",
    theme: "night",
    icon: "🌙",
    description: "Ancient tombs, eerie lights, and threats hidden in the dark.",
    descriptionAr: "مقابر قديمة وأضواء غامضة وتهديدات تختبئ في الظلام."
  },
  {
    id: "festival-of-echoes",
    name: "The Festival of Echoes",
    ar: "مهرجان الأصداء",
    subtitle: "A bright celebration with a dangerous rhythm",
    subtitleAr: "احتفال زاهٍ بإيقاع يخفي الخطر",
    theme: "festival",
    icon: "🎪",
    description: "Colorful stages, shifting rhythms, and coordinated monster attacks.",
    descriptionAr: "ساحات ملونة وإيقاعات متغيرة وهجمات وحوش منسقة."
  },
  {
    id: "primeval-wilds",
    name: "The Primeval Wilds",
    ar: "الأدغال البدائية",
    subtitle: "A living wilderness ruled by giant beasts",
    subtitleAr: "برية نابضة بالحياة تسيطر عليها وحوش عملاقة",
    theme: "primeval",
    icon: "🦕",
    description: "Ancient creatures, shifting terrain, and powerful wildlife.",
    descriptionAr: "كائنات عتيقة وتضاريس متغيرة وحياة برية قوية."
  },
  {
    id: "flooded-green-coast",
    name: "The Flooded Green Coast",
    ar: "الساحل الأخضر المغمور",
    subtitle: "A changing shoreline of water and land",
    subtitleAr: "شاطئ متغير تتداخل فيه المياه واليابسة",
    theme: "flood",
    icon: "🐚",
    description: "Rising water, narrow safe ground, and amphibious enemies.",
    descriptionAr: "مياه متصاعدة وأرض آمنة ضيقة وأعداء برمائيون."
  },
  {
    id: "riftbound-citadel",
    name: "The Riftbound Citadel",
    ar: "قلعة الصدوع",
    subtitle: "The final stand in the riftbound citadel",
    subtitleAr: "المواجهة الأخيرة في قلعة الصدوع",
    theme: "rift",
    icon: "⚔️",
    description: "A final stronghold where the campaign's learned threats converge.",
    descriptionAr: "حصن أخير تجتمع فيه التهديدات والقدرات التي تعلمها اللاعب."
  }
]);

export const MISSIONS_PER_WORLD = 10;

export const CAMPAIGN_STAGE_MAPPINGS = Object.freeze([
  Object.freeze({ worldId: "farm-valley", mission: 1, stageId: "1", implemented: true })
]);

export function getCampaignMissionAvailability(worldId, mission, stageConfig) {
  const mapping = CAMPAIGN_STAGE_MAPPINGS.find((entry) => entry.worldId === worldId && entry.mission === mission);
  if (!mapping) {
    return { stageId: null, implemented: false, configured: false, published: false, playable: false };
  }

  const stage = stageConfig?.stages?.[mapping.stageId];
  const configured = Boolean(
    stage?.monstersConfigured === true &&
    stage?.plantsConfigured === true &&
    Array.isArray(stage.monsters) &&
    stage.monsters.some((entry) => entry?.enabled !== false) &&
    Array.isArray(stage.plants) &&
    stage.plants.some((entry) => entry?.visible !== false && entry?.enabled !== false)
  );
  const published = stage?.published === true;
  const implemented = mapping.implemented === true;

  return {
    stageId: mapping.stageId,
    implemented,
    configured,
    published,
    playable: implemented && configured && published
  };
}
