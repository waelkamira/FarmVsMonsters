import { ATTACK } from "./anim.mjs";
const clamp=(value,min,max)=>Math.max(min,Math.min(max,Number(value)||0));
const color=(value,fallback=0xffffff)=>{const parsed=Number.parseInt(String(value||"" ).replace("#",""),16);return Number.isFinite(parsed)?parsed:fallback;};
const range=(value,fallback)=>Array.isArray(value)&&value.length===2?value:fallback;
const shapeFor=(type)=>type==="spark"?"spark":type==="splash"?"drop":type==="flash"?"dot":"puff";

/** Adapt original FX Studio particle settings to the game's pooled EffectDirector. */
export function createFxKitEffectDefinition(profile, channel, { height = 80, id = "fxkit" } = {}) {
 if (!profile || typeof profile !== "object") return null;
 let source = null, mode = "burst", shape = "puff", count = 0, hex = 0xffffff;
 let size = [.25, .55], life = 360, speed = [30, 90], spread = [0, 360], gravity = 0;
 let alpha = [1, 0], grow = null, colorVar = 0, spreadX = 0, jitterY = 0;
 let driftX = 0, wobble = 0, depthOffset = 0, spin = false;
 const averageLife = (value, fallback) => {
  const values = range(value, fallback);
  return Math.round((Number(values[0]) + Number(values[1])) / 2);
 };
 if (channel === "fire") {
  source = profile.muzzleFx;
  if (!source?.enabled) return null;
  shape = shapeFor(source.type); count = clamp(source.count, 1, 24);
  hex = color(source.color, 0xffe9a8);
  size = range(source.size, [.03, .06]).map(v => clamp(v * height / 32, .05, 1.8));
  life = averageLife(source.life, [200, 420]);
  const velocity = clamp(source.speed, .05, 2) * height;
  speed = [velocity * .35, velocity * 1.1];
  spin = source.type === "spark";
 } else if (channel === "impact") {
  source = profile.projectile?.impact;
  if (!source?.enabled) return null;
  shape = shapeFor(source.type); count = clamp(source.count, 1, 28);
  hex = color(source.color, 0xcdb88f);
  size = range(source.size, [.03, .07]).map(v => clamp(v * height / 32, .05, 1.8));
  life = averageLife(source.life, [250, 500]);
  const velocity = clamp(source.speed, .05, 2) * height;
  speed = [velocity * .35, velocity * 1.15];
 } else if (channel === "trail") {
  source = profile.projectile?.trail;
  if (!source?.enabled) return null;
  mode = "rise"; shape = "spark"; count = clamp(Math.round(source.rate / 12), 1, 8);
  hex = color(source.color, 0xffffff);
  size = range(source.size, [.015, .035]).map(v => clamp(v * height / 32, .04, .8));
  life = averageLife(source.life, [200, 420]); speed = [0, 0];
  alpha = range(source.alpha, [.6, 0]); spreadX = height * .01; jitterY = height * .01; grow = .3;
 } else if (channel === "hit") {
  source = profile.hit;
  if (!source) return null;
  shape = "spark"; count = 5; hex = color(source.flashColor, 0xff7070);
  size = [.18, .42]; life = clamp(source.flash, 80, 500); speed = [24, 80];
 } else if (channel === "death") {
  source = profile.hit;
  if (!source || !source.deathPuff) return null;
  shape = "puff"; count = clamp(source.deathPuff, 1, 24); hex = color(source.deathColor, 0xd8d8d8);
  size = [.25, .65]; life = 650; speed = [16, 52]; grow = 2.2;
 } else if (channel === "dust") {
  source = profile.dust;
  if (!source?.enabled) return null;
  mode = "rise"; shape = "puff"; count = clamp(source.stepBurst, 1, 10);
  hex = color(source.color, 0xcdb88f);
  size = range(source.size, [.05, .1]).map(v => clamp(v * height / 32, .05, 1));
  life = averageLife(source.life, [300, 650]);
  const riseSpeed = Number(source.rise ?? .1);
  speed = [Math.max(1, riseSpeed * height * .4), Math.max(2, riseSpeed * height * 1.2)];
  spreadX = Math.max(0, Number(source.spread ?? .28) * height * .5);
  jitterY = height * .015; driftX = (source.reverse ? 1 : -1) * (Number(source.drift) || 0) * height;
  grow = Number(source.grow ?? 1.9); alpha = range(source.alpha, [.55, 0]);
  colorVar = clamp(source.colorVar, 0, 1); depthOffset = source.front === false ? -.5 : .5;
 } else if (channel === "smoke") {
  source = profile.smoke;
  if (!source?.enabled) return null;
  mode = "rise"; shape = "puff"; count = clamp(Math.round(source.rate / 8), 1, 6);
  hex = color(source.color, 0xe6e6e6);
  size = range(source.size, [.04, .08]).map(v => clamp(v * height / 32, .05, 1.2));
  life = averageLife(source.life, [700, 1300]);
  const riseSpeed = Number(source.rise ?? .25);
  speed = [Math.max(1, riseSpeed * height * .5), Math.max(2, riseSpeed * height * 1.3)];
  spreadX = Math.max(0, Number(source.jitter ?? .04) * height);
  jitterY = spreadX * .5; driftX = (source.reverse ? 1 : -1) * Number(source.drift ?? .25) * height;
  wobble = Number(source.wobble ?? .05) * height; grow = Number(source.grow ?? 3);
  alpha = range(source.alpha, [.55, 0]); colorVar = clamp(source.colorVar, 0, 1);
  depthOffset = source.behind === false ? .5 : -.5;
 } else return null;
 const layer = mode === "rise"
  ? { type: "rise", shape, count, colors: [hex], speed, size, life, spreadX, jitterY, driftX, wobble, grow, alpha, colorVar, depthOffset, additive: false }
  : { type: "burst", shape, count, colors: [hex], speed, gravity, life, size, spread, alpha, grow, colorVar, spin, additive: false };
 const layers = [layer];
 if (channel === "hit" && source) {
  layers.unshift({ type: "tint", color: hex, life: clamp(source.flash, 80, 500), flicker: true });
 }
 if (channel === "fire" && source.smoke) {
  const smoke = profile.smoke || {};
  const smokeColor = color(smoke.color, 0xe6e6e6);
  const smokeSize = range(smoke.size, [.04, .08]).map(v => clamp(v * height / 32, .05, 1.2));
  layers.push({
   type: "burst", shape: "puff", count: 3, colors: [smokeColor],
   speed: [height * .12, height * .32], gravity: 0,
   life: averageLife(smoke.life, [500, 900]), size: smokeSize, spread: [0, 360],
   alpha: range(smoke.alpha, [.55, 0]), grow: Number(smoke.grow) || 2.2,
   colorVar: clamp(smoke.colorVar, 0, 1), additive: false
  });
 }
 return { id: id + "-" + channel, trigger: channel, layers };
}
export function playFxKitProfileEffect(effectDirector,profile,channel,context={}){
 const effect=createFxKitEffectDefinition(profile,channel,{height:context.height||80,id:context.assetId||"fxkit"});
 if(!effect||!effectDirector?.play)return false;
 return Boolean(effectDirector.play(effect,context));
}

/** Apply authored per-frame FX timeline durations to native Studio animation clips. */
export function applyFxKitTimelineToAnimationProfile(animationProfile, timeline) {
 if (!animationProfile || !timeline || typeof timeline !== "object") return animationProfile;
 const durations = new Map();
 const order = Array.isArray(timeline.frameOrder) ? timeline.frameOrder : Object.keys(timeline.frameDurations || {});
 for (const frameId of order) {
  const match = String(frameId).match(/__frame_(\d+)$/);
  const duration = Number(timeline.frameDurations?.[frameId]);
  if (match && Number.isFinite(duration) && duration >= 20 && duration <= 2000) {
   durations.set(Number(match[1]), duration);
  }
 }
 if (!durations.size) return animationProfile;
 const applyClip = (clip) => {
  if (!clip || !Number.isInteger(clip.startFrame) || !Number.isInteger(clip.endFrame) || clip.endFrame < clip.startFrame) return clip;
  const frameDurationsMs = Array.from({ length: clip.endFrame - clip.startFrame + 1 }, (_, index) =>
   durations.get(clip.startFrame + index) ?? clip.frameDurationsMs?.[index] ?? (1000 / Math.max(1, Number(clip.fps) || 10))
  );
  return { ...clip, frameDurationsMs };
 };
 return { ...animationProfile, idle: applyClip(animationProfile.idle), attack: applyClip(animationProfile.attack) };
}

const PRESET_ARC = Object.freeze({ lob: 0.35, shoot: 0, thrust: 0.04, whip: 0.08, swing: 0.1, smash: 0.14, ram: 0 });
/** Resolve original attack timing and power into bounded native battle tuning. */
export function resolveFxKitAttackRuntime(profile) {
 const attack = profile?.attack || {};
 const preset = Object.hasOwn(ATTACK, attack.preset) ? attack.preset : null;
 if (!preset) return { preset: null, durationMs: null, power: 1, arc: null, fireAt: null, keys: null, dash: false, shake: clamp(attack.shake ?? 0, 0, 0.03) };
 const definition = ATTACK[preset];
 const durationScale = clamp(attack.durScale ?? 1, 0.5, 2);
 return {
  preset,
  durationMs: clamp(definition.dur * durationScale, 250, 2200),
  power: clamp(attack.power ?? 1, 0, 2.5),
  arc: PRESET_ARC[preset],
  fireAt: clamp(definition.fireAt, 0, 1),
  keys: definition.keys,
  dash: Boolean(definition.dash),
  shake: clamp(attack.shake ?? 0, 0, 0.03)
 };
}
