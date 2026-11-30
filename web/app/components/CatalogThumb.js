import SpriteThumbnail from "./SpriteThumbnail.jsx";

const TWEMOJI = "https://cdn.jsdelivr.net/gh/twitter/twemoji@15.1.0/assets/72x72";
const ART = {
  stage: ["1f3f0", "Fantasy castle"],
  creatures: ["1f47e", "Creatures"],
  princess: ["1f478", "Princess"],
  farmer: ["1f9d1-200d-1f33e", "Farmer"]
};

export default function CatalogThumb({ id, label, src = "", rows = 1, columns = 1, frameCount = 1, className = "" }) {
  const [code, fallback] = ART[id] || ART.stage;
  const safeCode = code.replace(/[^a-f0-9-]/gi, "");
  const hasSource = typeof src === "string" && src.length > 0;
  const isSpriteSheet = Number(frameCount) > 1;
  return (
    <div className={`catalog-thumb ${className}`} role="img" aria-label={label || fallback}>
      <span className="catalog-thumb-glow" />
      {hasSource
        ? <SpriteThumbnail src={src} rows={rows} columns={columns} frameCount={frameCount} alt="" className="catalog-thumb-art" decorative />
        : <img src={`${TWEMOJI}/${safeCode}.png`} alt="" className="catalog-thumb-art" loading="lazy" />}
    </div>
  );
}
