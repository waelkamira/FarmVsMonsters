# Standalone BattleScene Preview

The standalone preview is a single generated HTML document that bundles the production Phaser `BattleScene`, `PauseScene`, and their shared runtime modules. It is generated at build time; the generated HTML is intentionally ignored by Git.

## Build

From `web/`:

```bash
npm ci
npm run preview:bundle
```

The generated file is `web/public/studio-preview.html`. Both `npm run dev` and `npm run build` generate it automatically.

The HTML bundles the JavaScript runtime. It is served from the same origin as the game so the existing static game assets under `/assets` and the optional FX sample-atlas endpoint remain available. It does not require the Next.js Studio page to render the battle scene, but the package payload must be supplied by a trusted producer.

## Obtain a validated runtime payload

Send the package ZIP to the authenticated Studio preview endpoint:

```http
POST /api/studio/universal-package-preview?includeRuntime=1
Cookie: fvm_studio_session=<valid Studio session>
Content-Type: multipart/form-data
packageZip=<package.zip>
```

The response includes:

- `temporaryRegistry.assets[0]`: the validated temporary character record.
- `runtimeResources[]`: validated resource IDs, paths, formats, SHA-256 digests, byte sizes, and base64 data URLs.
- `runtimeBytes`: total uncompressed runtime resource bytes.

The endpoint is read-only. Runtime bytes are returned only when `includeRuntime=1` is explicit. Each resource and the combined runtime payload are capped at 3 MB. The complete serialized JSON response is additionally capped at 4 MB to stay below the Vercel Function 4.5 MB response limit. The package is not written to the registry or public asset directory.

## Embed and load

Embed the generated HTML on the same origin:

```html
<iframe
  src="/studio-preview.html?embedded=1&previewSession=<opaque-session-id>"
  title="FarmVsMonsters BattleScene preview"
></iframe>
```

After the iframe load event, send the validated response data:

```js
iframe.contentWindow.postMessage(
  {
    type: "fvm-standalone-preview-load",
    sessionId,
    payload: {
      version: 1,
      asset: response.temporaryRegistry.assets[0],
      runtimeResources: response.runtimeResources
    }
  },
  window.location.origin
);
```

The `previewSession` query value and message `sessionId` must match. Use a fresh opaque value for each preview.

The standalone runtime maps package resource paths to temporary Blob URLs and maps the existing Studio test-catalog and stage-config requests to in-memory JSON. It then starts the real `BattleScene` in Studio playtest mode. No package code is evaluated.

## Commands and events

The embedding producer can send the existing test protocol to the iframe:

```js
iframe.contentWindow.postMessage(
  {
    type: "farm-studio-test-command",
    entityType: asset.type,
    assetId: asset.id,
    sessionId,
    command: "attack"
  },
  window.location.origin
);
```

Supported plant commands: `idle`, `attack`, `hit`, `death`, `spawn`.

Supported monster commands include: `idle`, `walk`, `run`, `attack`, `hit`, `death`, `spawn`.

The BattleScene reports observed `farm-studio-test-event` messages to the embedding page. Verify the event's `assetId` and `sessionId` before associating it with a preview.

## Lifecycle and isolation

- The preview runtime uses in-memory Blob URLs and revokes them when a new payload is loaded or the preview is destroyed.
- It does not import, publish, approve, or mutate Studio records.
- Studio playtest mode prevents the game from persisting audio preferences or player progression.
- The HTML is a single-file JavaScript runtime, not a fully offline asset archive; it needs the same-origin public game assets.
