import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const homePage = readFileSync(resolve(here, "../app/page.js"), "utf8");

test("homepage utility links render as JSX elements without literal newline escapes", () => {
  const start = homePage.indexOf('<nav className="codex-home-utility-links"');
  const end = homePage.indexOf("</nav>", start);
  assert.notEqual(start, -1, "homepage utility navigation exists");
  assert.notEqual(end, -1, "homepage utility navigation closes");
  const nav = homePage.slice(start, end + "</nav>".length);
  assert.ok(nav.includes('<a href="/stages">'));
  assert.ok(nav.includes('<a href="/account">'));
  assert.equal(nav.includes(String.raw`\\n`), false);
});
