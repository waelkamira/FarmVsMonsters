import assert from "node:assert/strict";
import { sampleKeys, ATTACK, moveOffsets, Spring, texToWorld, normToWorld, worldToNorm, muzzleWorld, projectileAt, NEUTRAL, scalePose, ParticleSim, Rate, spawnDust, spawnSmoke, spawnBurst, spawnTrail, defaultsFor, merge, mulberry32, BASE, hex, jitterColor } from "../game/fxkit/index.mjs";
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
for (const p of Object.values(ATTACK)) for (const pw of [0.3, 1, 2.5]) { const a = scalePose(sampleKeys(p.keys, 0), pw), b = scalePose(sampleKeys(p.keys, 1), pw); for (const k of ["x","y","r"]) { near(a[k],0); near(b[k],0);} near(a.sx,1); near(b.sx,1); }
const m = defaultsFor({ move: "foot" }).move;
near(moveOffsets(m, 0).y, moveOffsets(m, 2 * Math.PI * 40).y);
assert.ok(Math.abs(moveOffsets(m, 1.3, 0.25).r) < Math.abs(moveOffsets(m, 1.3, 1).r));
const m2 = { ...m, shake: 1 }; assert.notEqual(moveOffsets(m2, 1.0).x, 0);
const sp = new Spring(); sp.kick(0.1); let peak = 0; for (let i = 0; i < 300; i++) { sp.step(16); peak = Math.max(peak, Math.abs(sp.x)); }
assert.ok(peak > 0.02 && peak < 0.2, "peak " + peak); near(sp.x, 0, 1e-3); near(sp.v, 0, 1e-2);
const cfg = { width: 200, height: 300, pivot: { x: 0.4 }, muzzle: { x: 180, y: 80 } };
const R = muzzleWorld(cfg, { x: 500, y: 400, scale: 0.5, dir: 1, off: NEUTRAL }), L = muzzleWorld(cfg, { x: 500, y: 400, scale: 0.5, dir: -1, off: NEUTRAL });
near(R.x - 500, 500 - L.x); near(R.y, L.y);
for (const dir of [1, -1]) { const st = { x: 123, y: 456, scale: 0.37, dir, off: NEUTRAL }; const w = normToWorld(cfg, st, 0.3, 0.8); const n = worldToNorm(cfg, st, w.x, w.y); near(n.x, 0.3); near(n.y, 0.8); }
const g = texToWorld(cfg, { x: 0, y: 0, scale: 1, dir: 1, off: NEUTRAL }, cfg.pivot.x * cfg.width, cfg.height); near(g.x, 0); near(g.y, 0);
const p = { sx: 100, sy: 300, tx: 600, ty: 300, arc: 120 }; near(projectileAt(p, 0.5).y, 180);
assert.equal(defaultsFor({ move: "cart" }).smoke.enabled, true); assert.equal(defaultsFor({ move: "foot" }).smoke.enabled, false);
assert.ok(defaultsFor({ move: "heavy" }).dust.size[1] > BASE.dust.size[1]);
const mg = merge(defaultsFor({ move: "foot" }), { dust: { rate: 40, size: [0.1, 0.2] }, smoke: { emitters: [{ x: 0.2, y: 0.9 }, { x: 0.3, y: 0.8 }] } });
assert.equal(mg.dust.rate, 40); assert.equal(mg.dust.life[0], 300); assert.equal(mg.smoke.emitters.length, 2);
const rt = new Rate(); let n = 0; for (let i = 0; i < 100; i++) n += rt.take(20, 16.67); assert.ok(Math.abs(n - 33) <= 1, "n=" + n);
const D = defaultsFor({ move: "foot" }).dust, S = { ...defaultsFor({ move: "cart" }).smoke, jitter: 0.25 };
const mk = (seed) => ({ x: 100, y: 200, dir: 1, H: 100, W: 80, rng: mulberry32(seed) });
const s1 = new ParticleSim(); const s2 = new ParticleSim();
for (let i = 0; i < 20; i++) { spawnDust(s1, D, mk(7 + i)); spawnDust(s2, D, mk(7 + i)); }
assert.deepEqual(s1.list.map(p => [p.x, p.y]), s2.list.map(p => [p.x, p.y]));
const d0 = s1.list[0].x; s1.update(200); assert.ok(s1.list[0].x < d0, "dust drifts backwards (dir=+1 => -x)");
for (let i = 0; i < 40; i++) s1.update(100); assert.equal(s1.list.length, 0, "all dust faded");
const sm = new ParticleSim(); const ys = new Set(), xs = new Set(); const rng = mulberry32(3);
for (let i = 0; i < 30; i++) { const q = spawnSmoke(sm, S, { x: 50, y: 150, dir: -1, H: 100, W: 80, rng }); xs.add(Math.round(q.x)); ys.add(Math.round(q.y)); }
assert.ok(xs.size > 5 && ys.size > 5, "smoke puffs start from different spots");
assert.ok(sm.list[0].vx > 0, "dir=-1 drifts towards +x (backwards)");
const b = new ParticleSim(); for (const t of ["puff", "spark", "splash", "flash"]) assert.equal(spawnBurst(b, { type: t, count: 5, color: "#ff0000", size: [0.03, 0.06], life: [200, 400], speed: 0.6 }, { x: 0, y: 0 }, { H: 100, dir: 1, rng: mulberry32(1) }).length, 5);
const camSim = new ParticleSim(); camSim.add({ x: 0, y: 0, vx: 0, vy: 0, s0: 5, s1: 5, a0: 1, a1: 0, c: 0, life: 1000 }); for (let i = 0; i < 5; i++) camSim.update(100, { camVx: 100 }); near(camSim.list[0].x, -50, 1e-6);
assert.equal(hex("#ff8800"), 0xff8800); assert.equal(jitterColor(0x808080, 0, mulberry32(1)), 0x808080);
console.log("fxcore original tests passed");
