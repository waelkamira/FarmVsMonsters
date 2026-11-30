import { VFXRegistry } from "./VFXRegistry.mjs";

export function createDefaultVFXRegistry() {
  const registry = new VFXRegistry();
  registry.register("plant-charge", { kind: "burst", tint: 0xa8d86a, count: 5, durationMs: 260, depth: 32, endScale: 1.2 });
  registry.register("projectile-impact", { kind: "burst", tint: 0xffc247, count: 8, durationMs: 220, depth: 32, endScale: 2.1 });
  registry.register("projectile-trail", { kind: "trail", tint: 0xffc247, count: 3, durationMs: 180, depth: 14, endScale: 0.9 });
  registry.register("freeze-impact", { kind: "burst", tint: 0xbcecff, count: 9, durationMs: 320, depth: 25, endScale: 1.8 });
  registry.register("energy-pickup", { kind: "burst", tint: 0xf3bd73, count: 6, durationMs: 220, depth: 32, endScale: 1.4 });
  registry.register("dust-puff", { kind: "burst", tint: 0xd9c7a5, count: 7, durationMs: 320, depth: 28, endScale: 1.7 });
  registry.register("dizzy-stars", { kind: "burst", shape: "star", tint: 0xffdf62, count: 3, durationMs: 680, depth: 48, endScale: 1.2, rotationDegrees: 260 });
  registry.register("spawn-pop", { kind: "burst", tint: 0xffe39b, count: 6, durationMs: 260, depth: 31, endScale: 1.45 });
  return registry;
}
