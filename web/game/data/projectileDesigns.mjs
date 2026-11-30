// Projectile artwork and behavior are attached to individual Studio assets.
// There are intentionally no built-in plant projectile definitions.
export const PLANT_PROJECTILE_DESIGNS = Object.freeze({});
export function projectileDesignForPlant(plantId) {
  return PLANT_PROJECTILE_DESIGNS[plantId] || null;
}
