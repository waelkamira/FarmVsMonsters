import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const page=readFileSync(new URL("../app/studio/assets/[id]/page.js",import.meta.url),"utf8");
const lab=readFileSync(new URL("../app/studio/InteractionWorkbench.jsx",import.meta.url),"utf8");
test("asset details mount the interaction lab for plants and monsters",()=>{
 assert.match(page,/InteractionWorkbench key=/); assert.match(page,/assets=\{assets\}/);
 assert.match(lab,/data-testid="interaction-workbench"/); assert.match(lab,/النبتة تضرب الوحش/);
 assert.match(lab,/الوحش يضرب النبتة/); assert.match(lab,/studio-opponent-library/);
 assert.match(lab,/EffectPicker key=/);
 assert.match(lab,/onAssetUpdated/);
 assert.match(lab,/AnimatedCharacter/);
 assert.match(lab,/stateAnimations\?\.hurt/);
 assert.match(lab,/animationProfile\?\.attack/);
});
