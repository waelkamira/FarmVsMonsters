const STATUS_ALIASES = Object.freeze({
  fire: "burn",
  burning: "burn",
  ice: "freeze",
  shock: "electric-shock",
  electric: "electric-shock",
  toxin: "poison",
  blast: "explosion"
});

const STATUS_IDS = new Set(["burn", "freeze", "electric-shock", "poison", "explosion", "stun-stars"]);

export function resolveSingleImageMonsterStatus(effectIds) {
  const incoming = Array.isArray(effectIds) ? effectIds : [];
  const firstRecognized = incoming.find((id) =>
    ["fire", "burning", "ice", "shock", "electric", "toxin", "blast", ...STATUS_IDS].includes(id)
  );
  return STATUS_ALIASES[firstRecognized] || (STATUS_IDS.has(firstRecognized) ? firstRecognized : null);
}

export function resolveSingleImageMonsterVisualState({
  alive = true,
  freezeStage = 0,
  status = "",
  statusUntil = 0,
  hitUntil = 0,
  now = 0,
  isEating = false,
  isJumping = false,
  movementState = "idle"
} = {}) {
  // Death is terminal; lingering control/status timers must never mask it.
  if (!alive) return "death";
  if (Number(freezeStage) > 0) return "freeze";
  if (status && Number(now) < Number(statusUntil || 0)) return status;
  if (Number(hitUntil) > Number(now)) return "hit";
  if (isEating) return "attack";
  if (isJumping) return "jump";
  return ["walk", "run", "idle"].includes(movementState) ? movementState : "idle";
}
