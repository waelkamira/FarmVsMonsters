import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../app/monsters/page.js", import.meta.url), "utf8");
const styles = readFileSync(new URL("../app/game-glass-theme.css", import.meta.url), "utf8");

test("monster codex uses the published Studio catalog and its real combat profiles", () => {
  assert.match(page, /fetch\("\/assets\/studio-monster-catalog\.json"/);
  assert.match(page, /data\?\.monsters/);
  assert.match(page, /asset\.monsterProfile/);
  assert.match(page, /monster\.hp/);
  assert.match(page, /monster\.plantDamage/);
  assert.match(page, /className="monster-codex"/);
  assert.match(page, /monster-codex-grid/);
  assert.match(page, /monster-codex-card/);
  assert.match(styles, /\.monster-codex\{/);
  assert.doesNotMatch(page, /STAGE_ONE_MONSTERS|FUTURE_MONSTERS|MONSTER_ROSTER_TOTAL|loadDiscoveredMonsterIds/);
});

test("monster codex contains no static future monster placeholders or campaign unlock path", () => {
  assert.match(page, /No published, battle-ready Studio monsters/);
  assert.match(page, /Studio is the only source of monster identity/);
  assert.doesNotMatch(page, /not playable|not active enemies|unlockMonster|purchaseMonster|spawnMonster/);
});

test("bestiary keeps navigation to plant codex and seed selection", () => {
  assert.match(page, /href="\/plants"/);
  assert.match(page, /href="\/stage\/1\/select"/);
});
