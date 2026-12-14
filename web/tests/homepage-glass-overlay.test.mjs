import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../app/glass-ui-global.css", import.meta.url), "utf8");
const page = readFileSync(new URL("../app/page.js", import.meta.url), "utf8");

test("homepage full-screen content wrapper is not rendered as a blurred glass panel", () => {
  assert.match(page, /codex-home-minimal/);
  assert.match(page, /codex-home-center/);
  const exception = css.slice(css.lastIndexOf("Homepage exception:"));
  assert.match(exception, /\.codex-home-minimal > \.codex-home-center/);
  assert.match(exception, /background:transparent!important/);
  assert.match(exception, /backdrop-filter:none!important/);
  assert.match(exception, /-webkit-backdrop-filter:none!important/);
});

test("homepage logo and illustrated start button stay free of glass blur", () => {
  const exception = css.slice(css.lastIndexOf("Homepage exception:"));
  assert.match(exception, /\.codex-home-minimal \.farm-game-logo-center[\s\S]*?backdrop-filter:none!important/);
  assert.match(exception, /\.codex-home-minimal \.codex-start-image-button[\s\S]*?backdrop-filter:none!important/);
});

test("homepage start button keeps its centered transform on hover and press", () => {
  const exception = css.slice(css.lastIndexOf("Homepage exception:"));
  assert.match(exception, /\.codex-play-only:hover,[\s\S]*?\.codex-play-only:active\s*\{\s*transform:translateX\(-50%\)!important/);
});
