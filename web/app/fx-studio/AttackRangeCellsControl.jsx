"use client";

import { normalizeAttackRangeStage } from "../../game/studio/attackRangeCells.mjs";

export default function AttackRangeCellsControl({ value, onChange, label = "عدد المربعات الفارغة بين الوحش والنبتة", disabled = false }) {
  const selectedStage = normalizeAttackRangeStage(value);
  return <div className="fx-attack-range-control" role="group" aria-label={label}>
    <span>{label}</span>
    <div className="fx-attack-range-cells">
      {Array.from({ length: 8 }, (_, index) => {
        const stage = index + 1;
        const selected = selectedStage === stage;
        return <button type="button" key={stage} disabled={disabled} aria-pressed={selected}
          className={selected ? "is-selected" : ""} onClick={() => onChange(stage)}>
          <strong>{index}</strong><small>{index === 0 ? "نفس الخلية" : "فارغ"}</small>
        </button>;
      })}
    </div>
  </div>;
}
