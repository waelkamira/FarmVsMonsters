"use client";

import AtlasAnimationPreview from "../fx-studio/AtlasAnimationPreview.jsx";
import "../fx-studio/fx-studio-additions.css";

const ATLAS = "data:image/svg+xml;utf8," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600">' +
  '<rect x="0" y="0" width="200" height="300" fill="#3d7f4f"/>' +
  '<rect x="200" y="0" width="200" height="300" fill="#7f6a3d"/>' +
  '<rect x="400" y="0" width="200" height="300" fill="#7f3d4f"/>' +
  '<rect x="600" y="0" width="200" height="300" fill="#3d4f7f"/>' +
  '<circle cx="100" cy="150" r="60" fill="#ffffff"/></svg>'
);

const frames = [0, 1, 2, 3].map((index) => ({
  name: String(index),
  index,
  x: index * 200,
  y: 0,
  width: 200,
  height: 300,
  logicalWidth: 200,
  logicalHeight: 300,
  offsetX: 0,
  offsetY: 0,
  sourceSize: { w: 200, h: 300 },
  spriteSourceSize: { x: 0, y: 0, w: 200, h: 300 },
  trimmed: false
}));

const asset = {
  id: "atlas-preview-check",
  name: "Check Fixture",
  type: "monster",
  status: "draft",
  revision: 1,
  atlasFormat: "texturepacker-hash",
  atlasFrames: frames,
  atlasFrameConfig: { fps: 10 },
  atlasAnimations: {
    walk: { frames: [{ frame: "0" }, { frame: "1" }], fps: 10, loop: true },
    attack: { frames: [{ frame: "2" }, { frame: "3" }], fps: 8, loop: false }
  },
  atlasCombat: null,
  monsterProfile: {},
  previewUrl: ATLAS
};

export default function AtlasPreviewCheckPage() {
  return <main dir="rtl" style={{ padding: 16, background: "#101a16", minHeight: "100vh" }}>
    <AtlasAnimationPreview asset={asset} onSaved={async () => {}} />
  </main>;
}
