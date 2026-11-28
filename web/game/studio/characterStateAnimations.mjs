export const CHARACTER_ACTION_STATES = [
  { id: "idle", label: "خمول", loop: true, description: "الحركة الافتراضية عند عدم تنفيذ فعل آخر." },
  { id: "walk", label: "مشي", loop: true, description: "حركة التقدم العادية." },
  { id: "run", label: "جري", loop: true, description: "حركة التقدم السريعة." },
  { id: "attack", label: "هجوم", loop: false, description: "حركة الهجوم أو إطلاق المقذوف." },
  { id: "hurt", label: "إصابة", loop: false, description: "رد فعل الشخصية عند تلقي ضربة." },
  { id: "death", label: "موت", loop: false, description: "حركة الموت النهائية." }
];

export const CHARACTER_EFFECT_STATES = [
  { id: "burn", label: "احتراق", loop: true, description: "حالة احتراق مستمرة." },
  { id: "freeze", label: "تجميد", loop: true, description: "حالة تجميد مستمرة." },
  { id: "electric-shock", label: "صعق كهربائي", loop: true, description: "حالة صعق كهربائي." },
  { id: "poison", label: "تسمم", loop: true, description: "حالة تسمم." },
  { id: "stun-stars", label: "دوار", loop: true, description: "حالة دوار أو فقدان توازن." }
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
  if (!state) return { ok: false, error: "حالة الحركة أو التأثير غير مدعومة." };

  const rows = Math.max(1, Math.min(32, Math.round(Number(input.rows) || 1)));
  const columns = Math.max(1, Math.min(32, Math.round(Number(input.columns) || 1)));
  const frameCount = Math.max(1, Math.min(rows * columns, Math.round(Number(input.frameCount) || rows * columns)));
  const fps = Math.max(1, Math.min(60, Math.round(Number(input.fps) || 12)));
  const loop = typeof input.loop === "boolean" ? input.loop : state.loop;
  const path = String(input.path || "").trim();
  if (!path) return { ok: false, error: "مسار ملف الحالة مطلوب." };

  return {
    ok: true,
    profile: { stateId, path, rows, columns, frameCount, fps, loop, category: CHARACTER_ACTION_STATES.some((item) => item.id === stateId) ? "action" : "effect" }
  };
}
