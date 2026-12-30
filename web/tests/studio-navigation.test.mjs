import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const navigationPath = new URL("../app/studio/StudioNavigation.jsx", import.meta.url);
const stylesPath = new URL("../app/studio/studio-navigation.css", import.meta.url);

test("only the current Studio route receives persistent active navigation styling", async () => {
  const [navigation, styles] = await Promise.all([
    readFile(navigationPath, "utf8"),
    readFile(stylesPath, "utf8"),
  ]);

  assert.match(navigation, /const active = isActive\(pathname, link\.href, link\.exact\)/);
  assert.match(navigation, /active \? "is-active" : ""/);
  assert.match(navigation, /aria-current=\{active \? "page" : undefined\}/);
  assert.doesNotMatch(navigation, /link\.featured \? "is-featured"/);
  assert.doesNotMatch(styles, /\.studio-global-nav-link\.is-featured/);
  assert.match(styles, /\.studio-global-nav-link\.is-active\s*\{/);
});
