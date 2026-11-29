import SpriteThumbnail from "./SpriteThumbnail.jsx";

const TWEMOJI = "https://cdn.jsdelivr.net/gh/twitter/twemoji@15.1.0/assets/72x72";
const LOCAL_MONSTER_ICONS = { "01": "/assets/characters/monsters/01/01.png" };
const ART = {
  "01": ["1f47e", "Monster 01"],
  princess: ["1f478", "Princess"],
  farmer: ["1f9d1-200d-1f33e", "Farmer"],
  stage: ["1f3f0", "Fantasy castle"]
};

export default function CatalogThumb({ id, label, className = "", src = "", rows = 1, columns = 1, frameCount = 1 }) {
  const art = ART[id] || ART.stage;
  const safeCode = art[0].replace(/[^a-f0-9-]/gi, "");
  const image = src || LOCAL_MONSTER_ICONS[id];
  const spriteSheet = Number(frameCount) > 1 && Number(rows) * Number(columns) >= Number(frameCount);
  return (
    <div className={"catalog-thumb " + className} role="img" aria-label={label || art[1]}>
      <span className="catalog-thumb-glow" />
      {image && spriteSheet
        ? <SpriteThumbnail src={image} rows={rows} columns={columns} frameCount={frameCount} alt="" className="catalog-thumb-art" decorative />
        : <img src={image || (TWEMOJI + "/" + safeCode + ".png")} alt="" className="catalog-thumb-art" loading="lazy" onError={event => { if (image && !event.currentTarget.dataset.fallback) { event.currentTarget.dataset.fallback="true"; event.currentTarget.className="catalog-thumb-art"; event.currentTarget.src=TWEMOJI + "/" + safeCode + ".png"; return; } event.currentTarget.style.display="none"; }} />}
    </div>
  );
}
