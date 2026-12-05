import { build } from "esbuild";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(here, "..");
const outputPath = path.join(webRoot, "public", "studio-preview.html");
const entryPoint = path.join(webRoot, "game", "preview", "standalonePreviewEntry.mjs");

const result = await build({
  entryPoints: [entryPoint],
  outfile: path.join(webRoot, ".standalone-preview-runtime.js"),
  bundle: true,
  write: false,
  format: "iife",
  platform: "browser",
  target: ["es2020"],
  jsx: "automatic",
  loader: { ".json": "json", ".jsx": "jsx" },
  define: { "process.env.NODE_ENV": '"production"' },
  legalComments: "none",
  minify: true,
  sourcemap: false,
  logLevel: "info"
});
const bundle = result.outputFiles[0]?.text;
if (!bundle) throw new Error("esbuild did not emit the standalone preview runtime.");

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="same-origin">
  <title>FarmVsMonsters · Standalone BattleScene Preview</title>
  <style>
    :root{color-scheme:dark;font-family:Inter,Arial,sans-serif;background:#09170f;color:#f2fff1}
    *{box-sizing:border-box}body{margin:0;padding:16px;background:radial-gradient(ellipse at top,#234d32,#09170f 70%)}
    main{max-width:1180px;margin:0 auto}header{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:12px}
    h1{font-size:18px;margin:0}#preview-status{font-size:13px;color:#c5e8c9}
    #game{width:100%;aspect-ratio:1120/680;min-height:320px;overflow:hidden;border:1px solid #a9e5b055;border-radius:14px;background:#a8c978}
    #game canvas{display:block;max-width:100%;max-height:100%;margin:auto}
    .controls{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}
    button{border:1px solid #d5f4d766;border-radius:9px;padding:8px 13px;background:#286b43;color:#fff;font-weight:700;cursor:pointer}
    button:hover{background:#3a8755}button:disabled{opacity:.45;cursor:not-allowed}
    details{margin-top:12px;padding:10px;border:1px solid #ffffff24;border-radius:10px;background:#10271c}
    #preview-events{display:grid;gap:4px;padding-left:22px;font-size:12px;color:#c5e8c9}
  </style>
</head>
<body>
  <main>
    <header><h1>FarmVsMonsters · BattleScene Preview</h1><span id="preview-status" role="status">Waiting for a validated package from the producer…</span></header>
    <div id="game" aria-label="Standalone FarmVsMonsters BattleScene preview"></div>
    <div class="controls" aria-label="Character test commands">
      <button type="button" data-command="idle">Idle</button>
      <button type="button" data-command="attack">Attack</button>
      <button type="button" data-command="hit">Hit</button>
      <button type="button" data-command="death">Death</button>
      <button type="button" data-command="spawn">Spawn</button>
    </div>
    <details open><summary>Observed runtime events</summary><ol id="preview-events"></ol></details>
  </main>
  <script>/* FVM_STANDALONE_RUNTIME */</script>
  <script>
    document.querySelectorAll("[data-command]").forEach((button)=>button.addEventListener("click",()=>{
      const ok=window.FVMStandalonePreview?.command(button.dataset.command);
      if(!ok){const status=document.getElementById("preview-status");if(status)status.textContent="The BattleScene has not finished starting this character yet.";}
    }));
  </script>
</body>
</html>`.replace("/* FVM_STANDALONE_RUNTIME */", () => bundle);

await mkdir(path.dirname(outputPath), { recursive: true });
await writeFile(outputPath, html, "utf8");
process.stdout.write("Standalone BattleScene preview written to public/studio-preview.html (" + Buffer.byteLength(html) + " bytes).\n");
