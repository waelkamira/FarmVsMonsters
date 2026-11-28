export const CHARACTER_ACTION_STATES = [
  { id: "idle", label: "خمول", loop: true, hint: "ورقة هذه الحالة تحل محل حركة الخمول الافتراضية عند توفرها." },
  { id: "walk", label: "مشي", loop: true, hint: "ورقة المشي تُستخدم أثناء تقدم الوحش العادي." },
  { id: "run", label: "جري", loop: true, hint: "ورقة الجري تُستخدم أثناء الحركة السريعة." },
  { id: "attack", label: "هجوم", loop: false, hint: "ورقة الهجوم تُستخدم أثناء الضرب أو إطلاق المقذوف." },
  { id: "hurt", label: "إصابة", loop: false, hint: "ورقة الإصابة تُستخدم عند تلقي ضربة ثم تعود الحركة السابقة." },
  { id: "death", label: "موت", loop: false, hint: "ورقة الموت هي الحركة النهائية ولا تعود إلى الخمول." }
];

export const CHARACTER_EFFECT_STATES = [
  { id: "burn", effectId: "burn", label: "احتراق", loop: true, hint: "طبقة شخصية تظهر أثناء الاحتراق." },
  { id: "freeze", effectId: "freeze", label: "تجميد", loop: true, hint: "طبقة شخصية تظهر أثناء التجميد." },
  { id: "electric-shock", effectId: "electric-shock", label: "صعق كهربائي", loop: true, hint: "طبقة شخصية تظهر أثناء الصعق الكهربائي." },
  { id: "poison", effectId: "poison", label: "تسمم", loop: true, hint: "طبقة شخصية تظهر أثناء التسمم." },
  { id: "stun-stars", effectId: "stun-stars", label: "دوار", loop: true, hint: "طبقة شخصية تظهر أثناء الدوار أو فقدان التوازن." }
];

// Backward-compatible name: these are effect overlays, not the full action-state list.
export const CHARACTER_STATUS_STATES = CHARACTER_EFFECT_STATES;
export const CHARACTER_ANIMATION_STATES = [...CHARACTER_ACTION_STATES, ...CHARACTER_EFFECT_STATES];
const STATE_BY_ID = new Map(CHARACTER_ANIMATION_STATES.map((state) => [state.id, state]));

export function getCharacterAnimationState(stateId) {
  return STATE_BY_ID.get(String(stateId || "")) || null;
}

export function validateCharacterStateAnimation(input = {}) {
  const stateId = String(input.stateId || "");
  const state = getCharacterAnimationState(stateId);
  if (!state) return { valid: false, errors: ["حالة الحركة أو التأثير غير مدعومة."] };

  const rows = Math.max(1, Math.min(32, Math.round(Number(input.rows) || 1)));
  const columns = Math.max(1, Math.min(32, Math.round(Number(input.columns) || 1)));
  const frameCount = Math.max(1, Math.min(rows * columns, Math.round(Number(input.frameCount) || rows * columns)));
  const fps = Math.max(1, Math.min(60, Math.round(Number(input.fps) || 12)));
  const loop = typeof input.loop === "boolean" ? input.loop : state.loop;
  const path = String(input.path || "").trim();
  if (!path) return { valid: false, errors: ["مسار ملف الحالة مطلوب."] };

  return {
    valid: true,
    errors: [],
    profile: { stateId, path, rows, columns, frameCount, fps, loop }
  };
}

export function validateCharacterStateAnimations(input = {}) {
  const source = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const errors = [];
  for (const [stateId, value] of Object.entries(source)) {
    const result = validateCharacterStateAnimation({ ...(value || {}), stateId });
    if (!result.valid) errors.push(...result.errors.map((message) => `${stateId}: ${message}`));
  }
  return { valid: errors.length === 0, errors };
}
