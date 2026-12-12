import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const allowedFiles = new Map([
  ["/phaser.js", join(webRoot, "node_modules/phaser/dist/phaser.js")],
  ["/game/studio/atlasPreviewScene.mjs", join(webRoot, "game/studio/atlasPreviewScene.mjs")],
  ["/game/studio/atlasRuntime.mjs", join(webRoot, "game/studio/atlasRuntime.mjs")]
]);

const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Atlas Phaser browser integration</title></head>
<body>
  <div id="stage" style="width:480px;height:270px;overflow:hidden"></div>
  <script src="/phaser.js"></script>
  <script type="module">
    const result = window.previewTest = { ready: false, frameEvents: [], error: null, done: false };
    try {
      const { createStudioAtlasPreviewScene } = await import("/game/studio/atlasPreviewScene.mjs");
      const source = document.createElement("canvas");
      source.width = 24;
      source.height = 16;
      const sourceContext = source.getContext("2d");
      sourceContext.fillStyle = "#ff0000";
      sourceContext.fillRect(0, 0, 16, 16);
      sourceContext.fillStyle = "#00ff00";
      sourceContext.fillRect(16, 0, 8, 16);
      const image = new Image();
      image.onerror = () => { result.error = "Atlas fixture image failed to load"; result.done = true; };
      image.onload = () => {
        const animations = {
          walk: {
            frames: [{ frame: "red", durationMs: 80 }, { frame: "green", durationMs: 80 }],
            fps: 12,
            loop: true
          },
          attack: {
            frames: [{ frame: "green", durationMs: 80 }, { frame: "red", durationMs: 120 }],
            fps: 12,
            loop: false
          }
        };
        const asset = {
          id: "browser-atlas-fixture",
          atlasFormat: "texturepacker-json",
          atlasFrameConfig: { fps: 12 }
        };
        const atlasFrames = [
          { name: "red", index: 0, x: 0, y: 0, width: 16, height: 16, logicalWidth: 16, logicalHeight: 16, offsetX: 0, offsetY: 0, trimmed: false },
          { name: "green", index: 1, x: 16, y: 0, width: 8, height: 16, logicalWidth: 16, logicalHeight: 8, offsetX: 0, offsetY: 0, rotated: true, trimmed: true }
        ];
        const PreviewScene = createStudioAtlasPreviewScene(window.Phaser, {
          asset,
          image,
          atlasFrames,
          initialAnimations: animations,
          onReady: () => { result.ready = true; },
          onFrame: (name, index) => result.frameEvents.push({ name, index }),
          onComplete: () => { result.completed = true; },
          onError: (error) => { result.error = error?.message || String(error); result.done = true; }
        });
        const game = new window.Phaser.Game({
          type: window.Phaser.CANVAS,
          parent: document.getElementById("stage"),
          width: 960,
          height: 540,
          backgroundColor: "#263b2b",
          scale: { mode: window.Phaser.Scale.FIT, autoCenter: window.Phaser.Scale.CENTER_BOTH },
          audio: { noAudio: true },
          scene: [PreviewScene]
        });
        result.game = game;
        game.events.once("ready", () => {
          try {
            const scene = game.scene.getScene("StudioAtlasPreviewScene");
            result.sceneActive = scene.sys.isActive();
            result.normalizedRotatedFrame = scene.atlasFrames[1].rotated === false;
            result.rotatedFrameSize = [scene.atlasFrames[1].width, scene.atlasFrames[1].height];
            scene.setPreview({
              animationName: "walk", playing: false, speed: 1, frameIndex: 0,
              flipX: false, zoom: 1, animations, seekToken: 1
            });
            requestAnimationFrame(() => {
              result.initialFrame = scene.sprite.frame.name;
              scene.setPreview({
                animationName: "walk", playing: false, speed: 1, frameIndex: 1,
                flipX: false, zoom: 1, animations, seekToken: 2
              });
              requestAnimationFrame(() => {
                result.seekFrame = scene.sprite.frame.name;
                scene.setPreview({
                  animationName: "attack", playing: false, speed: 1, frameIndex: 1,
                  flipX: false, zoom: 1, animations, seekToken: 3
                });
                requestAnimationFrame(() => {
                  result.attackLocalFrame = scene.sprite.frame.name;
                  scene.setPreview({
                    animationName: "walk", playing: true, speed: 1, frameIndex: 0,
                    flipX: false, zoom: 1, animations, seekToken: 2
                  });
                  setTimeout(() => {
                    result.playFrame = scene.sprite.frame.name;
                    result.isPlaying = scene.sprite.anims.isPlaying;
                    scene.setPreview({
                      animationName: "walk", playing: false, speed: 1, frameIndex: 1,
                      flipX: false, zoom: 1, animations, seekToken: 2
                    });
                    result.isPaused = scene.sprite.anims.isPaused;
                    result.canvasSize = [game.canvas.width, game.canvas.height];
                    const canvasRect = game.canvas.getBoundingClientRect();
                    result.canvasClientSize = [Math.round(canvasRect.width), Math.round(canvasRect.height)];
                    result.done = true;
                  }, 240);
                });
              });
            });
          } catch (error) {
            result.error = error?.stack || error?.message || String(error);
            result.done = true;
          }
        });
      };
      image.src = source.toDataURL("image/png");
    } catch (error) {
      result.error = error?.stack || error?.message || String(error);
      result.done = true;
    }
  </script>
</body>
</html>`;

const server = createServer(async (request, response) => {
  const pathname = new URL(request.url || "/", "http://127.0.0.1").pathname;
  if (pathname === "/") {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(html);
    return;
  }
  const filePath = allowedFiles.get(pathname);
  if (!filePath) {
    response.writeHead(404);
    response.end("Not found");
    return;
  }
  try {
    const body = await readFile(filePath);
    response.writeHead(200, {
      "content-type": pathname.endsWith(".mjs") ? "text/javascript; charset=utf-8" : "text/javascript; charset=utf-8",
      "cache-control": "no-store"
    });
    response.end(body);
  } catch (error) {
    response.writeHead(500);
    response.end(error.message);
  }
});

let browser;
try {
  await new Promise((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolveListen);
  });
  const address = server.address();
  browser = await chromium.launch({ headless: true, args: ["--use-gl=angle", "--use-angle=swiftshader"] });
  const page = await browser.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto(`http://127.0.0.1:${address.port}/`);
  await page.waitForFunction(() => window.previewTest?.done === true, null, { timeout: 20000 });
  const result = await page.evaluate(() => ({
    ...window.previewTest,
    game: undefined
  }));
  assert.equal(result.error, null, result.error || "Phaser preview failed without an error message.");
  assert.equal(result.ready, true, "Phaser scene did not become ready.");
  assert.equal(result.sceneActive, true);
  assert.equal(result.normalizedRotatedFrame, true, "Rotated TexturePacker frame was not normalized.");
  assert.deepEqual(result.rotatedFrameSize, [16, 8]);
  assert.equal(result.initialFrame, "red", "Phaser did not select the first animation frame.");
  assert.equal(result.seekFrame, "green", "Phaser seeking did not select the requested frame.");
  assert.equal(result.attackLocalFrame, "red", "A second animation did not use its own clip-local frame index.");
  assert.ok(result.frameEvents.length >= 2, "Phaser did not publish animation frame updates.");
  assert.equal(result.isPlaying, true, "Phaser Animation Manager did not enter the playing state.");
  assert.equal(result.isPaused, true, "Phaser Animation Manager did not pause.");
  assert.deepEqual(result.canvasSize, [960, 540]);
  assert.deepEqual(result.canvasClientSize, [480, 270], "Phaser FIT did not keep its 16:9 canvas inside the bounded preview host.");
  assert.deepEqual(pageErrors, [], "Browser reported an uncaught page error.");
  process.stdout.write("Atlas Phaser browser integration passed: frame registration, rotated frame normalization, seek, playback, pause, and bounded 16:9 canvas fitting.\n");
} finally {
  await browser?.close();
  await new Promise((resolveClose) => server.close(resolveClose));
}
