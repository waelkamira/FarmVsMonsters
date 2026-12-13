"use client";

export default function AtlasGameScaleControl({ value, onChange, disabled = false, label = "حجم النبتة أو الوحش داخل اللعبة" }) {
  const percent = Math.round(Math.max(100, Math.min(1000, Number(value) || 100)));
  return <label className="fx-atlas-game-size-control fx-atlas-game-size-control--panel" aria-label={label}>
    <span className="fx-atlas-game-size-heading">
      <strong>{label}</strong>
      <output>{(percent / 100).toFixed(2)}×</output>
      <small>{percent}%</small>
    </span>
    <input type="range" min="100" max="1000" step="1" value={percent}
      aria-label="مضاعف حجم النبات أو الوحش في اللعبة"
      aria-valuetext={(percent / 100).toFixed(2) + "×"}
      disabled={disabled}
      onChange={(event) => onChange(Number(event.target.value))} />
    <span className="fx-atlas-game-size-ruler" aria-hidden="true">
      {Array.from({ length: 10 }, (_, index) => index + 1).map((mark) => <span key={mark}><i />{mark}×</span>)}
    </span>
    <small>من 1× إلى 10× بدقة 0.01×. يغيّر الحجم الفعلي لهذه الشخصية في ساحة اللعب.</small>
  </label>;
}
