import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../app/monsters/page.js", import.meta.url), "utf8");
const styles = readFileSync(new URL("../app/game-glass-theme.css", import.meta.url), "utf8");

test("monster bestiary retains its dedicated glass-codex layout", () => {
  assert.match(page, /className="monster-codex"/);
  assert.match(page, /monster-codex-grid/);
  assert.match(page, /monster-entry/);
  assert.match(styles, /\.monster-codex\{/);
  assert.match(styles, /\.monster-entry\{/);
});

test("monster bestiary reads only the published Studio catalog", () => {
  assert.match(page, /studio-monster-catalog\.json/);
  assert.match(page, /data\?\.monsters/);
  assert.match(page, /No monsters are published yet/);
  assert.doesNotMatch(page, /STAGE_ONE_MONSTERS|FUTURE_MONSTERS|loadDiscoveredMonsterIds/);
  assert.doesNotMatch(page, /unlockMonster|purchaseMonster|spawnMonster/);
});

test("bestiary keeps navigation to plant codex and seed selection", () => {
  assert.match(page, /href="\/plants"/);
  assert.match(page, /href="\/stage\/1\/select"/);
});
