import { EFFECT_SHAPES, getEffect, normalizeEffectIds } from "./effectLibrary.mjs";
import { DEFAULT_EFFECT_ANCHOR, resolveEffectAnchorPoint } from "./effectAnchors.mjs";
import { detectVFXQuality } from "../core/VFXConfig.mjs";

/**
 * يشغّل تأثيرات المكتبة داخل مشهد Phaser: صورة + صوت.
 *
 * ضمانات:
 *  - تجميلي فقط: لا يلمس HP ولا السرعة ولا الأرقام العشوائية للمحاكاة (يستخدم Math.random).
 *  - أي خطأ هنا يُبتلع ولا يوقف اللعب.
 *  - ميزانية كائنات حسب جودة الجهاز حتى لا يتباطأ الهاتف.
 */

const QUALITY = Object.freeze({
  high: Object.freeze({ maxObjects: 120, particleScale: 1 }),
  medium: Object.freeze({ maxObjects: 64, particleScale: 0.7 }),
  low: Object.freeze({ maxObjects: 28, particleScale: 0.4 })
});

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const TEXTURE_PREFIX = "fx-shape-";
const ADD_BLEND = 1; // Phaser.BlendModes.ADD

const rand = (min, max) => min + Math.random() * (max - min);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const clampNumber = (value, min, max, fallback) => Number.isFinite(Number(value)) ? Math.max(min, Math.min(max, Number(value))) : fallback;

export function applyEffectContextModifiers(effect, context = {}) {
  if (!effect || !Array.isArray(effect.layers)) return effect;
  const scale = clampNumber(context.scale, 0.05, 6, 1);
  const alpha = clampNumber(context.alpha, 0, 1, 1);
  const intensity = clampNumber(context.intensity, 0, 5, 1);
  const speed = clampNumber(context.speed, 0.1, 4, 1);
  const rotation = clampNumber(context.rotation, -360, 360, 0);
  const durationMs = clampNumber(context.durationMs, 0, 10000, 0);
  const originalDuration = Math.max(1, ...effect.layers.map((layer) => (Number(layer.delay) || 0) + (Number(layer.life) || 0)));
  const timeScale = (durationMs > 0 ? durationMs / originalDuration : 1) / speed;
  const spatialFields = ["size", "radius", "width", "height", "spreadX", "spreadY", "originSpreadX", "originSpreadY", "jitterX", "jitterY", "wobble", "distance", "thickness", "gravity", "length"];
  const layers = effect.layers.map((layer) => {
    const next = { ...layer };
    for (const field of spatialFields) {
      if (typeof next[field] === "number") next[field] *= scale;
      else if (Array.isArray(next[field])) next[field] = next[field].map((value) => Number(value) * scale);
    }
    if (typeof next.count === "number") next.count = Math.max(1, Math.round(next.count * intensity));
    if (Array.isArray(next.speed)) next.speed = next.speed.map((value) => Number(value) * speed);
    else if (typeof next.speed === "number") next.speed *= speed;
    if (typeof next.life === "number") next.life = Math.max(50, Math.min(10000, next.life * timeScale));
    if (typeof next.delay === "number") next.delay = Math.max(0, Math.min(10000, next.delay * timeScale));
    if (Array.isArray(next.alpha)) next.alpha = next.alpha.map((value) => Math.max(0, Math.min(1, Number(value) * alpha)));
    else if (typeof next.alpha === "number") next.alpha = Math.max(0, Math.min(1, next.alpha * alpha));
    if (typeof next.angle === "number") next.angle += rotation;
    if (Array.isArray(next.spread)) next.spread = next.spread.map((value) => Number(value) + rotation);
    return next;
  });
  return { ...effect, layers };
}

const varyColor = (value, amount = 0) => {
  const variance = Math.max(0, Math.min(1, Number(amount) || 0)) * 255;
  if (!variance) return value;
  const channel = (shift) => Math.max(0, Math.min(255, Math.round(shift)));
  const r = channel(((value >> 16) & 255) + rand(-variance, variance));
  const g = channel(((value >> 8) & 255) + rand(-variance, variance));
  const b = channel((value & 255) + rand(-variance, variance));
  return (r << 16) | (g << 8) | b;
};

/** يولّد ملمس أشكال الجسيمات (+ خط المطر) مرة واحدة. يشاركه EffectDirector وAmbientFX. */
export function ensureEffectTextures(scene, warn = () => {}) {
  if (!scene?.textures || !scene?.make?.graphics) return;
  for (const [name, commands] of Object.entries(EFFECT_SHAPES)) {
    const key = TEXTURE_PREFIX + name;
    if (scene.textures.exists(key)) continue;
    try {
      const g = scene.make.graphics({ x: 0, y: 0, add: false });
      g.fillStyle(0xffffff, 1);
      for (const cmd of commands) {
        if (cmd.t === "circle") g.fillCircle(cmd.x, cmd.y, cmd.r);
        else if (cmd.t === "poly") g.fillPoints(cmd.pts.map(([x, y]) => ({ x, y })), true);
      }
      g.generateTexture(key, 32, 32);
      g.destroy();
    } catch (error) {
      warn("texture", error);
    }
  }
  if (!scene.textures.exists("fx-ambient-rain")) {
    try {
      const g = scene.make.graphics({ x: 0, y: 0, add: false });
      g.fillStyle(0xffffff, 1);
      g.fillRect(0, 0, 2, 18);
      g.generateTexture("fx-ambient-rain", 2, 18);
      g.destroy();
    } catch (error) {
      warn("texture", error);
    }
  }
}

export function detectEffectQuality(scene, navigatorInfo = globalThis.navigator) {
  return detectVFXQuality(scene, navigatorInfo);
}

export class EffectDirector {
  constructor(scene, { quality = null, getVolume = () => 100, reducedMotion = false, depth = 36 } = {}) {
    this.scene = scene;
    this.quality = QUALITY[quality] ? quality : detectEffectQuality(scene);
    this.limits = QUALITY[this.quality];
    this.getVolume = getVolume;
    this.reducedMotion = Boolean(reducedMotion);
    this.depth = depth;
    this.live = 0;
    this.soundCooldowns = new Map();
    this.lastShakeAt = -Infinity;
    this.auras = new Set();
    this.warned = false;
    this.destroyed = false;
    this.enabled = true;
    this.ensureTextures();
  }

  /** ينشئ ملمس كل شكل جسيم مرة واحدة (أبيض، ليُلوَّن لاحقاً بـ tint). */
  ensureTextures() {
    ensureEffectTextures(this.scene, (id, error) => this.#warn(id, error));
  }

  setQuality(quality) {
    if (!QUALITY[quality]) return;
    this.quality = quality;
    this.limits = QUALITY[quality];
  }

  /**
   * يشغّل تأثيراً واحداً.
   * ctx: { x, y, view?, facing? (1 يمين / -1 يسار), depth? }
   * يعيد true إذا بدأ التشغيل.
   */
  play(effectId, ctx = {}) {
    if (!this.enabled || this.destroyed) return false;
    const effect = typeof effectId === "string" ? getEffect(effectId) : effectId;
    if (!effect || !Number.isFinite(ctx.x) || !Number.isFinite(ctx.y)) return false;
    try {
      const preparedEffect = applyEffectContextModifiers(effect, ctx);
      this.#playSound(preparedEffect);
      const origin = this.#resolveEffectOrigin(ctx);
      const effectContext = { ...ctx, ...origin };
      for (const layer of preparedEffect.layers) {
        if (layer.delay > 0 && this.scene.time?.delayedCall) {
          this.scene.time.delayedCall(layer.delay, () => this.#runLayerSafe(layer, effectContext, preparedEffect));
        } else {
          this.#runLayerSafe(layer, effectContext, preparedEffect);
        }
      }
      return true;
    } catch (error) {
      this.#warn(effect.id, error);
      return false;
    }
  }

  /** يشغّل كل التأثيرات المعيّنة التي تطابق نوع الحدث. */
  playAssigned(effectIds, trigger, ctx = {}) {
    const ids = normalizeEffectIds(effectIds);
    let started = 0;
    for (const id of ids) {
      const effect = getEffect(id);
      if (effect && effect.trigger === trigger && this.play(effect, { ...ctx, effectAnchor: ctx.effectAnchors?.[id] || (effect.layers.some((layer) => layer.type === "orbit") ? DEFAULT_EFFECT_ANCHOR : null) })) started += 1;
    }
    return started;
  }

  /** يبدأ تأثيرات "بشكل مستمر" لكائن. getContext يُعيد null عند زوال الكائن. */
  startAuras(effectIds, getContext) {
    const stops = [];
    for (const id of normalizeEffectIds(effectIds)) {
      const effect = getEffect(id);
      if (effect?.trigger === "aura") stops.push(this.#startAura(effect, getContext));
    }
    return () => stops.forEach((stop) => stop());
  }

  stopAll() {
    for (const stop of [...this.auras]) stop();
  }

  destroy() {
    if (this.destroyed) return;
    this.stopAll();
    this.destroyed = true;
    this.scene = null;
  }

  // ------------------------------------------------------------------ داخلي
  #startAura(effect, getContext) {
    let event = null;
    let stopped = false;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      this.auras.delete(stop);
      try { event?.remove?.(false); } catch { /* cosmetic */ }
    };
    const interval = Math.max(300, effect.auraIntervalMs || 1000);
    try {
      event = this.scene.time.addEvent({
        delay: interval,
        loop: true,
        startAt: Math.floor(Math.random() * interval),
        callback: () => {
          const ctx = getContext?.();
          if (!ctx || this.destroyed) return stop();
          this.play(effect, { ...ctx, effectAnchor: ctx.effectAnchors?.[effect.id] || (effect.layers.some((layer) => layer.type === "orbit") ? DEFAULT_EFFECT_ANCHOR : null) });
        }
      });
      this.auras.add(stop);
    } catch (error) {
      this.#warn(effect.id, error);
    }
    return stop;
  }

  #runLayerSafe(layer, ctx, effect) {
    if (this.destroyed || !this.scene) return;
    try {
      this.#runLayer(layer, ctx);
    } catch (error) {
      this.#warn(effect.id, error);
    }
  }

  #runLayer(layer, ctx) {
    switch (layer.type) {
      case "burst": return this.#burst(layer, ctx);
      case "rise": return this.#rise(layer, ctx);
      case "ring": return this.#ring(layer, ctx);
      case "flash": return this.#flash(layer, ctx);
      case "bolt": return this.#bolt(layer, ctx);
      case "tint": return this.#tint(layer, ctx);
      case "shake": return this.#shake(layer);
      case "squash": return this.#squash(layer, ctx);
      case "orbit": return this.#orbit(layer, ctx);
      case "slash": return this.#slash(layer, ctx);
      case "wobble": return this.#wobble(layer, ctx);
      case "hop": return this.#hop(layer, ctx);
      case "jitter": return this.#jitter(layer, ctx);
      case "speedLines": return this.#speedLines(layer, ctx);
      default: return undefined;
    }
  }

  #reserve(wanted) {
    const free = Math.max(0, this.limits.maxObjects - this.live);
    const granted = Math.min(wanted, free);
    this.live += granted;
    return granted;
  }

  #release(count) {
    this.live = Math.max(0, this.live - count);
  }

  #depth(ctx) {
    return ctx.depth ?? this.depth;
  }

  #makeSprite(shape, x, y, scale, color, additive, depth) {
    const key = TEXTURE_PREFIX + (EFFECT_SHAPES[shape] ? shape : "dot");
    const sprite = this.scene.add.image(x, y, key);
    sprite.setScale(scale).setTint(color).setDepth(depth);
    if (additive) sprite.setBlendMode(ADD_BLEND);
    return sprite;
  }

  #animate(duration, onUpdate, onDone) {
    const state = { t: 0 };
    this.scene.tweens.add({
      targets: state,
      t: 1,
      duration,
      ease: "Linear",
      onUpdate: () => onUpdate(clamp01(state.t)),
      onComplete: onDone
    });
  }

  #burst(layer, ctx) {
    const wanted = Math.max(1, Math.round(layer.count * this.limits.particleScale));
    const count = this.#reserve(wanted);
    if (!count) return;
    const depth = this.#depth(ctx);
    const mirror = ctx.facing === -1;
    const lifeSec = layer.life / 1000;
    const particles = [];
    for (let i = 0; i < count; i += 1) {
      let angle = rand(layer.spread[0], layer.spread[1]) * DEG;
      if (mirror) angle = Math.PI - angle;
      const speed = rand(layer.speed[0], layer.speed[1]);
      const size = rand(layer.size[0], layer.size[1]);
      const startX = ctx.x + rand(-(layer.originSpreadX || 0), layer.originSpreadX || 0);
      const startY = ctx.y + rand(-(layer.originSpreadY || 0), layer.originSpreadY || 0);
      const color = varyColor(pick(layer.colors), layer.colorVar);
      particles.push({
        sprite: this.#makeSprite(layer.shape, startX, startY, size, color, layer.additive, depth + (layer.depthOffset || 0)),
        x0: startX, y0: startY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size,
        spin: layer.spin ? rand(-6, 6) : 0
      });
    }
    const grows = layer.shape === "puff";
    this.#animate(layer.life, (t) => {
      const s = t * lifeSec;
      for (const p of particles) {
        if (!p.sprite.active) continue;
        p.sprite.setPosition(p.x0 + p.vx * s, p.y0 + p.vy * s + 0.5 * layer.gravity * s * s);
        const alpha = Array.isArray(layer.alpha) ? layer.alpha : [1, 0];
        const grow = Number.isFinite(layer.grow) ? layer.grow : (grows ? 1.9 : 0.55);
        p.sprite.setAlpha(alpha[0] + (alpha[1] - alpha[0]) * t);
        p.sprite.setScale(p.size * (1 + (grow - 1) * t));
        if (p.spin) p.sprite.rotation = p.spin * s;
      }
    }, () => {
      for (const p of particles) p.sprite.destroy();
      this.#release(count);
    });
  }

  #rise(layer, ctx) {
    const wanted = Math.max(1, Math.round(layer.count * this.limits.particleScale));
    const count = this.#reserve(wanted);
    if (!count) return;
    const depth = this.#depth(ctx);
    const dir = layer.down ? 1 : -1;
    const particles = [];
    for (let i = 0; i < count; i += 1) {
      const size = rand(layer.size[0], layer.size[1]);
      const startX = ctx.x + rand(-layer.spreadX, layer.spreadX);
      const startY = ctx.y + (layer.down ? -34 : rand(-(layer.jitterY || 6), layer.jitterY || 10));
      particles.push({
        sprite: this.#makeSprite(layer.shape, startX, startY, size, varyColor(pick(layer.colors), layer.colorVar), layer.additive, depth + (layer.depthOffset || 0)),
        x0: startX, y0: startY, size,
        speed: rand(layer.speed[0], layer.speed[1]),
        driftX: (layer.driftX || 0) * (ctx.facing === -1 ? -1 : 1),
        wobble: layer.wobble || 6,
        phase: rand(0, TAU)
      });
    }
    const lifeSec = layer.life / 1000;
    this.#animate(layer.life, (t) => {
      const s = t * lifeSec;
      for (const p of particles) {
        if (!p.sprite.active) continue;
        p.sprite.setPosition(p.x0 + p.driftX * s + Math.sin(p.phase + s * 5) * p.wobble, p.y0 + dir * p.speed * s);
        const alpha = Array.isArray(layer.alpha) ? layer.alpha : [0, 0.95, 0];
        const alphaValue = alpha.length > 2
          ? (t < 0.5 ? alpha[0] + (alpha[1] - alpha[0]) * (t * 2) : alpha[1] + (alpha[2] - alpha[1]) * ((t - 0.5) * 2))
          : alpha[0] + (alpha[1] - alpha[0]) * t;
        const grow = Number.isFinite(layer.grow) ? layer.grow : 0.7;
        p.sprite.setAlpha(clamp01(alphaValue));
        p.sprite.setScale(p.size * (1 + (grow - 1) * t));
      }
    }, () => {
      for (const p of particles) p.sprite.destroy();
      this.#release(count);
    });
  }

  #ring(layer, ctx) {
    if (!this.#reserve(1)) return;
    const circle = this.scene.add.circle(ctx.x, ctx.y, layer.radius, 0xffffff, 0)
      .setStrokeStyle(layer.width, layer.color, ctx.alpha ?? 1)
      .setDepth(this.#depth(ctx));
    const from = layer.inward ? 1 : 0.2;
    const to = layer.inward ? 0.2 : 1;
    this.#animate(layer.life, (t) => {
      if (!circle.active) return;
      circle.setScale(from + (to - from) * t);
      circle.setAlpha(layer.inward ? t : 1 - t);
    }, () => { circle.destroy(); this.#release(1); });
  }

  #flash(layer, ctx) {
    if (!this.#reserve(1)) return;
    const glow = this.scene.add.circle(ctx.x, ctx.y, layer.radius, layer.color, 0.85 * (ctx.alpha ?? 1))
      .setDepth(this.#depth(ctx))
      .setBlendMode(ADD_BLEND);
    this.#animate(layer.life, (t) => {
      if (!glow.active) return;
      glow.setScale(0.8 + t * 0.9);
      glow.setAlpha(0.85 * (1 - t) * (ctx.alpha ?? 1));
    }, () => { glow.destroy(); this.#release(1); });
  }

  #bolt(layer, ctx) {
    if (!this.#reserve(1)) return;
    const g = this.scene.add.graphics().setDepth(this.#depth(ctx)).setBlendMode(ADD_BLEND);
    const width = layer.width || 3;
    const draw = () => {
      g.clear();
      for (let b = 0; b < layer.count; b += 1) {
        const startX = ctx.x + (layer.fromTop ? rand(-8, 8) : rand(-34, 34));
        const startY = ctx.y - layer.height * (layer.fromTop ? 1 : rand(0.55, 1));
        const endX = ctx.x + rand(-6, 6);
        const endY = ctx.y + 8;
        const segments = layer.fromTop ? 12 : 7;
        const path = [[startX, startY]];
        for (let i = 1; i < segments; i += 1) {
          const k = i / segments;
          path.push([startX + (endX - startX) * k + rand(-14, 14), startY + (endY - startY) * k]);
        }
        path.push([endX, endY]);
        for (const [w, color, alpha] of [[width + 4, layer.color, 0.35], [width, layer.color, 0.9], [Math.max(1, width - 2), 0xffffff, 1]]) {
          g.lineStyle(w, color, alpha);
          g.beginPath();
          g.moveTo(path[0][0], path[0][1]);
          for (let i = 1; i < path.length; i += 1) g.lineTo(path[i][0], path[i][1]);
          g.strokePath();
        }
      }
    };
    draw();
    let redrawn = false;
    let lastStep = 0;
    this.#animate(layer.life, (t) => {
      if (!g.active) return;
      if (layer.regenerateMs > 0) {
        const step = Math.floor((t * layer.life) / layer.regenerateMs);
        if (step !== lastStep) { lastStep = step; draw(); }
        g.setAlpha((1 - t * t * 0.6) * (ctx.alpha ?? 1));
        return;
      }
      if (!redrawn && t > 0.4) { redrawn = true; draw(); }
      g.setAlpha((1 - t * t) * (ctx.alpha ?? 1));
    }, () => { g.destroy(); this.#release(1); });
  }

  #tintables(view, depth = 0, out = []) {
    if (!view || depth > 3) return out;
    if (typeof view.setTint === "function") out.push(view);
    if (Array.isArray(view.list)) for (const child of view.list) this.#tintables(child, depth + 1, out);
    return out;
  }

  #tint(layer, ctx) {
    const view = ctx.view;
    if (!view?.active) return;
    const targets = this.#tintables(view);
    if (!targets.length) return;
    const token = (view.__fxTintToken = (view.__fxTintToken || 0) + 1);
    const apply = (on, color = layer.color) => {
      for (const obj of targets) {
        if (!obj.active) continue;
        if (!on) { obj.clearTint?.(); continue; }
        if (layer.fill && obj.setTintFill) obj.setTintFill(color); else obj.setTint(color);
      }
    };
    apply(true);
    const slowed = [];
    if (layer.slowAnim) {
      for (const obj of targets) {
        if (obj.anims && Number.isFinite(obj.anims.timeScale)) { slowed.push([obj, obj.anims.timeScale]); obj.anims.timeScale = 0.5; }
      }
    }
    if ((layer.flicker || layer.flickerColors) && this.scene.time?.addEvent) {
      let step = 0;
      const colors = Array.isArray(layer.flickerColors) && layer.flickerColors.length ? layer.flickerColors : null;
      const flicker = this.scene.time.addEvent({
        delay: 45,
        loop: true,
        callback: () => {
          step += 1;
          if (view.__fxTintToken !== token) return;
          if (colors) apply(true, colors[step % colors.length]); else apply(step % 2 === 0);
        }
      });
      this.scene.time.delayedCall(layer.life, () => flicker.remove(false));
    }
    this.scene.time.delayedCall(layer.life, () => {
      for (const [obj, scale] of slowed) if (obj.anims) obj.anims.timeScale = scale;
      if (view.__fxTintToken === token) apply(false);
    });
  }

  #shake(layer) {
    if (this.reducedMotion) return;
    const now = this.scene.time?.now ?? Date.now();
    if (now - this.lastShakeAt < 120) return;
    this.lastShakeAt = now;
    this.scene.cameras?.main?.shake?.(layer.ms, layer.intensity);
  }

  #squash(layer, ctx) {
    const view = ctx.view;
    if (!view?.active || view.getData?.("fxSquashing")) return;
    const sx0 = view.scaleX;
    const sy0 = view.scaleY;
    view.setData?.("fxSquashing", true);
    const done = () => {
      if (view.active) { view.setScale(sx0, sy0); view.setData?.("fxSquashing", false); }
    };
    if (layer.from) {
      view.setScale(sx0 * layer.sx, sy0 * (layer.fromY ?? 0.2));
      this.scene.tweens.add({ targets: view, scaleX: sx0, scaleY: sy0, duration: layer.life, ease: "Back.easeOut", onComplete: done });
    } else {
      this.scene.tweens.add({
        targets: view, scaleX: sx0 * layer.sx, scaleY: sy0 * layer.sy,
        duration: Math.max(40, layer.life / 2), yoyo: true, ease: "Quad.easeOut", onComplete: done
      });
    }
  }

  #resolveEffectOrigin(ctx) {
    const view = ctx?.view;
    const anchor = ctx?.effectAnchor;
    if (!anchor || !view?.active || typeof view.getBounds !== "function") return { x: ctx.x, y: ctx.y };
    try {
      const point = resolveEffectAnchorPoint(view.getBounds(), anchor);
      if (point) return point;
    } catch { /* use the original impact point */ }
    return { x: ctx.x, y: ctx.y };
  }

  #orbit(layer, ctx) {
    const count = this.#reserve(layer.count);
    if (!count) return;
    const depth = this.#depth(ctx);
    const stars = [];
    for (let i = 0; i < count; i += 1) {
      stars.push({ sprite: this.#makeSprite(layer.shape, ctx.x, ctx.y, 0.55, layer.color, true, depth), base: (i / count) * TAU });
    }
    this.#animate(layer.life, (t) => {
      const fade = t > 0.75 ? (1 - t) / 0.25 : 1;
      const origin = ctx.effectAnchor ? this.#resolveEffectOrigin(ctx) : { x: ctx.x, y: ctx.y - layer.height };
      for (const s of stars) {
        if (!s.sprite.active) continue;
        const a = s.base + t * TAU * 2.5;
        s.sprite.setPosition(origin.x + Math.cos(a) * layer.radius, origin.y + Math.sin(a) * layer.radius * 0.35);
        s.sprite.setAlpha(fade * (ctx.alpha ?? 1));
        s.sprite.rotation = a;
      }
    }, () => {
      for (const s of stars) s.sprite.destroy();
      this.#release(count);
    });
  }

  #slash(layer, ctx) {
    if (!this.#reserve(1)) return;
    const flip = ctx.facing === -1 ? -1 : 1;
    const g = this.scene.add.graphics({ x: ctx.x, y: ctx.y }).setDepth(this.#depth(ctx));
    const radius = layer.size * 0.6;
    g.lineStyle(8, layer.color, 0.45 * (ctx.alpha ?? 1));
    g.beginPath(); g.arc(0, 0, radius, -2.3, -0.5, false); g.strokePath();
    g.lineStyle(4, layer.color, ctx.alpha ?? 1);
    g.beginPath(); g.arc(0, 0, radius, -2.2, -0.6, false); g.strokePath();
    g.setRotation(layer.angle * DEG * flip);
    g.setScale(flip, 1);
    this.#animate(layer.life, (t) => {
      if (!g.active) return;
      g.setAlpha(1 - t);
      g.setScale(flip * (0.8 + t * 0.4), 0.8 + t * 0.4);
    }, () => { g.destroy(); this.#release(1); });
  }

  /** تمايل جيلاتيني: تذبذب الزاوية ±amp درجة ثم عودتها لقيمتها الأصلية بالضبط. */
  #wobble(layer, ctx) {
    const view = ctx.view;
    if (this.reducedMotion || !view?.active || view.getData?.("fxWobbling")) return;
    const base = view.angle ?? 0;
    view.setData?.("fxWobbling", true);
    this.#animate(layer.life, (t) => {
      if (view.active) view.angle = base + layer.amp * Math.sin(t * Math.PI * 2 * layer.cycles) * (1 - t);
    }, () => {
      if (!view.active) return;
      view.angle = base;
      view.setData?.("fxWobbling", false);
    });
  }

  /** قفزة صغيرة في المكان. تُطبَّق كإزاحة نسبية فلا تتعارض مع تحديث موضع الكائن من اللعبة. */
  #hop(layer, ctx) {
    const view = ctx.view;
    if (this.reducedMotion || !view?.active || view.getData?.("fxHopping")) return;
    view.setData?.("fxHopping", true);
    let applied = 0;
    this.#animate(layer.life, (t) => {
      if (!view.active) return;
      const next = -layer.height * Math.sin(Math.PI * t);
      view.y += next - applied;
      applied = next;
    }, () => {
      if (!view.active) return;
      view.y -= applied;
      view.setData?.("fxHopping", false);
    });
  }

  /** ارتجاف أفقي سريع (نسبي) يُلغى بالكامل عند الانتهاء. */
  #jitter(layer, ctx) {
    const view = ctx.view;
    if (this.reducedMotion || !view?.active || view.getData?.("fxJittering")) return;
    view.setData?.("fxJittering", true);
    let applied = 0;
    this.#animate(layer.life, (t) => {
      if (!view.active) return;
      const step = Math.floor((t * layer.life) / 40);
      const next = (step % 2 === 0 ? 1 : -1) * layer.px * (1 - t * 0.5);
      view.x += next - applied;
      applied = next;
    }, () => {
      if (!view.active) return;
      view.x -= applied;
      view.setData?.("fxJittering", false);
    });
  }

  /** خطوط سرعة بيضاء تتوسع للخارج من مركز الضربة (أسلوب الكوميكس). */
  #speedLines(layer, ctx) {
    if (this.reducedMotion || !this.#reserve(1)) return;
    const g = this.scene.add.graphics({ x: ctx.x, y: ctx.y }).setDepth(this.#depth(ctx));
    const offset = Math.random() * TAU;
    const angles = Array.from({ length: layer.count }, (_, i) => offset + (i / layer.count) * TAU + (Math.random() - 0.5) * 0.18);
    this.#animate(layer.life, (t) => {
      if (!g.active) return;
      g.clear();
      g.lineStyle(layer.width, layer.color, 1 - t);
      const near = layer.inner + (layer.outer - layer.inner) * t * 0.55;
      const far = layer.inner + (layer.outer - layer.inner) * (0.35 + t * 0.65);
      for (const a of angles) {
        g.beginPath();
        g.moveTo(Math.cos(a) * near, Math.sin(a) * near);
        g.lineTo(Math.cos(a) * far, Math.sin(a) * far);
        g.strokePath();
      }
    }, () => { g.destroy(); this.#release(1); });
  }

  /**
   * قطعة منفصلة (خوذة، ذراع...) تطير في قوس فيزيائي مع دوران ثم تتلاشى وتُحذف.
   * config: { x, y, texture?, frame?, shape?, color?, size?, vx?, vy?, gravity?, spin?, life?, facing?, depth? }
   */
  detachPart(config = {}) {
    if (!this.enabled || this.destroyed || !Number.isFinite(config.x) || !Number.isFinite(config.y)) return false;
    if (!this.#reserve(1)) return false;
    try {
      const facing = config.facing === -1 ? -1 : 1;
      const useTexture = typeof config.texture === "string" && this.scene.textures?.exists?.(config.texture);
      const sprite = useTexture
        ? this.scene.add.image(config.x, config.y, config.texture, config.frame)
        : this.scene.add.image(config.x, config.y, TEXTURE_PREFIX + (EFFECT_SHAPES[config.shape] ? config.shape : "shard"));
      sprite.setDepth(config.depth ?? this.depth);
      if (!useTexture) sprite.setTint(config.color ?? 0xcccccc);
      const size = config.size ?? (useTexture ? 1 : 0.9);
      sprite.setScale(size);
      const vx = (config.vx ?? rand(90, 170)) * facing;
      const vy = config.vy ?? -rand(180, 280);
      const gravity = config.gravity ?? 620;
      const spin = (config.spin ?? rand(5, 9)) * facing;
      const life = config.life ?? 900;
      const sec = life / 1000;
      this.#animate(life, (t) => {
        if (!sprite.active) return;
        const s = t * sec;
        sprite.setPosition(config.x + vx * s, config.y + vy * s + 0.5 * gravity * s * s);
        sprite.rotation = spin * s;
        sprite.setAlpha(t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4);
      }, () => { sprite.destroy(); this.#release(1); });
      return true;
    } catch (error) {
      this.#release(1);
      this.#warn("detachPart", error);
      return false;
    }
  }

  /** نص (ضرر/مورد) يقفز للأعلى ويكبر بحركة Back.easeOut ثم يتلاشى. */
  floatingText(text, ctx = {}, options = {}) {
    if (!this.enabled || this.destroyed || !Number.isFinite(ctx.x) || !Number.isFinite(ctx.y)) return false;
    if (!this.scene.add?.text || !this.#reserve(1)) return false;
    try {
      const label = this.scene.add.text(ctx.x, ctx.y, String(text).slice(0, 12), {
        fontFamily: options.fontFamily || "Arial Black, Arial, sans-serif",
        fontSize: (options.size ?? 26) + "px",
        color: options.color || "#fff3b0",
        stroke: options.stroke || "#3a2410",
        strokeThickness: 5
      }).setOrigin(0.5).setDepth(ctx.depth ?? this.depth + 1).setScale(0.4);
      const rise = options.rise ?? 46;
      const life = options.life ?? 800;
      const rest = () => { if (label.active) label.destroy(); this.#release(1); };
      this.scene.tweens.add({
        targets: label, y: ctx.y - rise, scaleX: 1.15, scaleY: 1.15,
        duration: Math.round(life * 0.55), ease: "Back.easeOut",
        onComplete: () => {
          if (!label.active) return this.#release(1);
          this.scene.tweens.add({ targets: label, alpha: 0, duration: Math.round(life * 0.45), onComplete: rest });
        }
      });
      return true;
    } catch (error) {
      this.#release(1);
      this.#warn("floatingText", error);
      return false;
    }
  }

  #playSound(effect) {
    const sound = effect.sound;
    const scene = this.scene;
    if (!sound || !scene?.sound || !scene.cache?.audio?.exists?.(sound.key)) return;
    const base = Number(this.getVolume()) || 0;
    if (base <= 0) return;
    const now = scene.time?.now ?? Date.now();
    const last = this.soundCooldowns.get(sound.key) ?? -Infinity;
    if (now - last < (sound.cooldownMs ?? 0)) return;
    this.soundCooldowns.set(sound.key, now);
    try {
      scene.sound.play(sound.key, { volume: clamp01((base / 100) * (sound.volume ?? 1)), rate: rand(0.95, 1.05) });
    } catch (error) {
      this.#warn(sound.key, error);
    }
  }

  #warn(id, error) {
    if (this.warned) return;
    this.warned = true;
    console.warn(`[EffectDirector] cosmetic effect failed (${id}); gameplay is unaffected.`, error);
  }
}

export default EffectDirector;
