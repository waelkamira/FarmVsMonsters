const SPARK_TEXTURE = "p001-electric-spark";

function ensureSparkTexture(scene) {
  if (scene.textures.exists(SPARK_TEXTURE)) return;
  const texture = scene.textures.createCanvas(SPARK_TEXTURE, 16, 16);
  const context = texture.getContext();
  const gradient = context.createRadialGradient(8, 8, 0, 8, 8, 8);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.4, "rgba(150,220,255,.8)");
  gradient.addColorStop(1, "rgba(80,170,255,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 16, 16);
  texture.refresh();
}

/**
 * Native Phaser implementation of the P001 electric orb overlay.
 * It deliberately consumes validated rig anchors instead of executing the
 * package's electric-tree-fx.js source file.
 */
export function attachElectricTreePlantFX(scene, sprite, profile) {
  if (!scene?.sys?.isActive?.() || !sprite?.active || !profile?.rig) return null;
  ensureSparkTexture(scene);
  const part = profile.rig.parts?.find(item => item.id === "orb" && item.type === "wheel");
  const source = profile.sourceImage;
  const orb = part?.center || profile.anchors?.weapon || { x: source.width / 2, y: source.height / 2 };
  const radius = Number(part?.geometry?.radiusX) || 42;
  const ring = { x: 150, y: 132, rx: 55, ry: 78 };
  const pad = Number(profile.rig.pad) || 8;
  const additive = "ADD";
  const effectDepth = Number(sprite.parentContainer?.depth ?? sprite.depth) || 0;
  const arcs = scene.add.graphics().setBlendMode(additive).setDepth(effectDepth + 1);
  const dots = scene.add.graphics().setBlendMode(additive).setDepth(effectDepth + 1);
  const particles = scene.add.particles(0, 0, SPARK_TEXTURE, {
    angle: { min: 0, max: 360 },
    speed: { min: 25, max: 110 },
    lifespan: { min: 350, max: 800 },
    scale: { start: 0.9, end: 0 },
    alpha: { start: 1, end: 0 },
    gravityY: 50,
    blendMode: additive,
    tint: [0xffffff, 0x9fe3ff, 0x4db3ff],
    frequency: 70,
    quantity: 1
  }).setDepth(effectDepth + 1);

  const state = {
    charge: 0,
    arcTimer: 0,
    dots: [0, 1, 2, 3].map(index => ({
      angle: index * 1.57,
      velocity: (index % 2 ? -1 : 1) * (0.0016 + index * 0.0004),
      offset: index * 3
    })),
    destroyed: false
  };
  const worldPoint = (x, y) => {
    const matrix = sprite.getWorldTransformMatrix();
    return matrix.transformPoint(x + pad - sprite.displayOriginX, y + pad - sprite.displayOriginY);
  };
  const drawBolt = (x1, y1, x2, y2, segments, jitter) => {
    const points = [{ x: x1, y: y1 }];
    const dx = x2 - x1, dy = y2 - y1, length = Math.hypot(dx, dy) || 1;
    const nx = -dy / length, ny = dx / length;
    for (let index = 1; index < segments; index++) {
      const t = index / segments, random = (Math.random() - 0.5) * jitter;
      points.push({ x: x1 + dx * t + nx * random, y: y1 + dy * t + ny * random });
    }
    points.push({ x: x2, y: y2 });
    for (const [width, alpha, color] of [[6, 0.22, 0x4db3ff], [2, 0.95, 0xffffff]]) {
      arcs.lineStyle(width, color, alpha).beginPath().moveTo(points[0].x, points[0].y);
      points.slice(1).forEach(point => arcs.lineTo(point.x, point.y));
      arcs.strokePath();
    }
  };
  const drawArcs = () => {
    arcs.clear();
    const scale = Math.abs(sprite.scaleX) || 1;
    const center = worldPoint(orb.x, orb.y);
    const edge = worldPoint(ring.x, ring.y);
    const count = 2 + Math.floor(3 * state.charge + Math.random() * 2);
    const radiusPx = radius * scale * (1 + 0.28 * state.charge);
    for (let index = 0; index < count; index++) {
      const angle = Math.random() * Math.PI * 2;
      const endAngle = angle + (Math.random() - 0.5) * 0.5;
      const start = worldPoint(orb.x + Math.cos(angle) * radius, orb.y + Math.sin(angle) * radius);
      const end = worldPoint(ring.x + Math.cos(endAngle) * ring.rx, ring.y + Math.sin(endAngle) * ring.ry);
      drawBolt(start.x, start.y, end.x, end.y, 7, 16 * scale);
    }
    return { center, radiusPx };
  };
  const update = (_time, delta) => {
    if (state.destroyed || !sprite.active) return;
    const scale = Math.abs(sprite.scaleX) || 1;
    const charge = state.charge;
    state.arcTimer -= Math.max(0, Number(delta) || 0);
    if (state.arcTimer <= 0) {
      state.arcTimer = 110 - 70 * charge + Math.random() * 60;
      drawArcs();
    }
    const center = worldPoint(orb.x, orb.y);
    particles.setPosition(center.x, center.y);
    particles.setFrequency(Math.max(14, 70 - charge * 56), 1);
    particles.setScale(scale);
    dots.clear();
    state.dots.forEach(dot => {
      dot.angle += dot.velocity * delta * (1 + 3 * charge);
      for (let index = 0; index < 8; index++) {
        const angle = dot.angle - index * 0.1 * Math.sign(dot.velocity);
        const point = worldPoint(orb.x + Math.cos(angle) * (radius + 9 + dot.offset), orb.y + Math.sin(angle) * (radius + 9 + dot.offset) * 0.95);
        dots.fillStyle(0xc4efff, (1 - index / 8) * 0.9)
          .fillCircle(point.x, point.y, (3.2 - index * 0.3) * (1 + charge * 0.5) * Math.max(0.6, scale));
      }
    });
  };
  scene.events.on("update", update);

  const api = {
    setCharge(value) {
      state.charge = Math.max(0, Math.min(1, Number(value) || 0));
      return api;
    },
    worldPoint,
    flash() {
      if (state.destroyed || !sprite.active) return api;
      const center = worldPoint(orb.x, orb.y);
      const scale = Math.abs(sprite.scaleX) || 1;
      const wave = scene.add.graphics().setBlendMode(additive).setDepth(effectDepth + 2);
      scene.tweens.addCounter({
        from: 0, to: 1, duration: 320,
        onUpdate: tween => {
          const progress = tween.getValue();
          wave.clear().lineStyle(5 * (1 - progress) + 1, 0xbfeaff, 1 - progress)
            .strokeCircle(center.x, center.y, (radius + progress * 90) * scale);
        },
        onComplete: () => wave.destroy()
      });
      const burst = scene.add.particles(center.x, center.y, SPARK_TEXTURE, {
        speed: { min: 90, max: 280 }, angle: { min: 0, max: 360 }, lifespan: 500,
        scale: { start: 1.5, end: 0 }, blendMode: additive, emitting: false
      }).setDepth(effectDepth + 2);
      burst.explode(26);
      scene.time.delayedCall(700, () => burst.destroy());
      return api;
    },
    destroy() {
      if (state.destroyed) return;
      state.destroyed = true;
      scene.events.off("update", update);
      arcs.destroy();
      dots.destroy();
      particles.destroy();
    }
  };
  sprite.once("destroy", api.destroy);
  scene.events.once("shutdown", api.destroy);
  return api;
}
