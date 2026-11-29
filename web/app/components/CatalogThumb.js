const TWEMOJI = "https://cdn.jsdelivr.net/gh/twitter/twemoji@15.1.0/assets/72x72";
const ART = {
  princess: ["1f478", "Princess"],
  farmer: ["1f9d1-200d-1f33e", "Farmer"],
  stage: ["1f3f0", "Fantasy castle"]
};
export default function CatalogThumb({ id, label, className = "" }) {
  const [code, fallback] = ART[id] || ART.stage;
  const safeCode = code.replace(/[^a-f0-9-]/gi, "");
  return <div className={`catalog-thumb ${className}`} role="img" aria-label={label || fallback}>
    <span className="catalog-thumb-glow" />
    <img src={`${TWEMOJI}/${safeCode}.png`} alt="" className="catalog-thumb-art" loading="lazy"
      onError={event => { event.currentTarget.style.display = "none"; }} />
  </div>;
}
