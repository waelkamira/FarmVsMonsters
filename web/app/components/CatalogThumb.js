import SpriteThumbnail from "./SpriteThumbnail.jsx";

const TWEMOJI = "https://cdn.jsdelivr.net/gh/twitter/twemoji@15.1.0/assets/72x72";
const SPRITE_SHEET_MONSTERS = new Set(["01"]);
const LOCAL_MONSTER_ICONS = { "01": "/assets/characters/monsters/01/01.png" };
const ART = { "01":["1f47e","Monster 01"], princess:["1f478","Princess"], farmer:["1f9d1-200d-1f33e","Farmer"], stage:["1f3f0","Fantasy castle"] };
export default function CatalogThumb({ id, label, className = "" }) {
  const [code, fallback] = ART[id] || ART.stage; const safeCode = code.replace(/[^a-f0-9-]/gi, ""); const localIcon = LOCAL_MONSTER_ICONS[id];
  return <div className={`catalog-thumb ${className}`} role="img" aria-label={label || fallback}><span className="catalog-thumb-glow" />{SPRITE_SHEET_MONSTERS.has(id) && localIcon ? <SpriteThumbnail src={localIcon} rows={3} columns={4} frameCount={12} alt="" className="catalog-thumb-art" decorative /> : <img src={localIcon || `${TWEMOJI}/${safeCode}.png`} alt="" className="catalog-thumb-art" loading="lazy" onError={event => { if (localIcon && !event.currentTarget.dataset.fallback) { event.currentTarget.dataset.fallback="true"; event.currentTarget.className="catalog-thumb-art"; event.currentTarget.src=`${TWEMOJI}/${safeCode}.png`; return; } event.currentTarget.style.display="none"; }} />}</div>;
}
