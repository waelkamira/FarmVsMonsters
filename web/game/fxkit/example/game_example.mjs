// Original kit's Phaser integration example, adapted to FarmVsMonsters' module paths.
import { Unit, FXSystem, ProjectileSystem } from "../index.mjs";

export class FXKitExampleScene extends Phaser.Scene {
  constructor() { super("fxkit-example"); }
  preload() {
    this.load.atlas("units", "/api/fx-kit/sample-atlas", "/fx-kit/data/atlas.json");
    this.load.json("units_data", "/fx-kit/data/units.json");
    this.load.json("fx_profiles", "/fx-kit/data/fx_profiles.json");
  }
  create() {
    const units = this.cache.json.get("units_data").units;
    const profiles = this.cache.json.get("fx_profiles").profiles;
    this.fx = new FXSystem(this, { max: 400, quality: 0.8 });
    this.projectiles = new ProjectileSystem(this, "units", this.fx);
    const createUnit = (id, x, y, dir) => new Unit(this, units[id], x, y, {
      scale: 0.4, dir, fx: this.fx, projectiles: this.projectiles, profile: profiles[id]
    });
    this.monster = createUnit("u001_04", 900, 420, -1);
    this.plant = createUnit("u001_02", 120, 420, 1);
    this.plant.autoVelocity = false;
    this.plant.velocity = 0;
    this.time.addEvent({
      delay: 1800, loop: true,
      callback: () => this.plant.attack(this.monster.x, this.monster.y - 60, () => this.monster.hit(10))
    });
  }
  update(time, delta) {
    this.monster.setPosition(this.monster.x - 40 * delta / 1000, this.monster.y);
    this.monster.update(time, delta);
    this.plant.update(time, delta);
    this.projectiles.update(delta);
    this.fx.update(delta);
  }
  shutdown() {
    this.monster?.destroy();
    this.plant?.destroy();
    this.projectiles?.destroy?.();
    this.fx?.destroy?.();
  }
}
