import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const homePage = readFileSync(resolve(here, "../app/page.js"), "utf8");

test("homepage utility links render as JSX elements without literal newline escapes", () => {
  const nav = homePage.match(/<nav className="codex-home-utility-links"[\\s\\S]*?<\\/nav>/)?.[0];
  assert.ok(nav, "homepage utility navigation exists");
  assert.match(nav, /<a href="\\/stages">/);
  assert.match(nav, /<a href="\\/account">/);
  assert.doesNotMatch(nav, /\\\\n/);
});
